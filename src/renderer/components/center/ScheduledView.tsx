import { useState, type ReactElement } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { createRequestId } from '../../../shared/ids';
import type {
  ComposerAgentSlotSpec,
  ComposerApprovalMode,
} from '../../api/runComposerSwarm';
import type {
  CreateScheduleRequest,
  ForgeWorkspaceScope,
  ScheduledOccurrence,
  ScheduledOccurrenceStatus,
  ScheduledJobItem,
  SkillPackageItem,
} from '../../api/types';
import type { ScheduledModelSelection } from '../../api/scheduledActionBuilder';
import type { ApprovalMode } from '../types/uiModels';
import { ScheduledCreateForm } from './ScheduledCreateForm';
import {
  AlertIcon,
  CheckIcon,
  DiscussionIcon,
  ExternalLinkIcon,
  GitBranchIcon,
  NewChatPencilIcon,
  PlayIcon,
  PlusIcon,
  RefreshIcon,
  ScheduledIcon,
  SwarmNodesIcon,
} from '../icons/MonolineIcons';

export interface ScheduledViewProps {
  readonly gatewayOnline: boolean;
  readonly activeWorkspaceId: string | null;
  readonly activeWorkspaceName: string;
  readonly activeWorkspacePath: string | null;
  readonly activeWorkspaceScope: ForgeWorkspaceScope | null;
  readonly schedules: readonly ScheduledJobItem[];
  readonly skillPackages: readonly SkillPackageItem[];
  readonly defaultSelection: ScheduledModelSelection;
  readonly defaultChatApprovalMode: ApprovalMode;
  readonly defaultSwarmApprovalMode: ComposerApprovalMode;
  readonly defaultSwarmCount: number;
  readonly defaultSwarmSlots: readonly ComposerAgentSlotSpec[];
  readonly excludedModelIds: readonly string[];
  readonly onRefreshSchedules?: (() => Promise<void>) | undefined;
  readonly onCreateSchedule: (request: CreateScheduleRequest) => Promise<void>;
  readonly onToggleSchedule: (scheduleId: string, enabled: boolean) => Promise<void>;
  readonly onRunScheduleNow: (scheduleId: string, requestId: string) => Promise<void>;
  readonly onDeleteSchedule: (scheduleId: string) => Promise<void>;
  readonly onOpenOccurrence?: (
    (job: ScheduledJobItem, occurrence: ScheduledOccurrence) => void
  ) | undefined;
}

function actionName(action: ScheduledJobItem['action'], t: TFunction): string {
  if (action === null) return t('admin.scheduled.kindNeedsSetup');
  if (action.kind === 'discussion') return t('admin.scheduled.kindDiscussion');
  if (action.kind === 'swarm') {
    return action.request.staged_dag_waves ? 'DAG (3-Wave)' : 'Swarm';
  }
  return t('admin.scheduled.kindChat');
}

function ActionBadgeIcon({ action }: { readonly action: ScheduledJobItem['action'] }): ReactElement | null {
  if (action === null) return null;
  if (action.kind === 'discussion') return <DiscussionIcon className="w-3 h-3" />;
  if (action.kind === 'swarm') {
    return action.request.staged_dag_waves
      ? <GitBranchIcon className="w-3 h-3" />
      : <SwarmNodesIcon className="w-3 h-3" />;
  }
  return <NewChatPencilIcon className="w-3 h-3" />;
}

const OCCURRENCE_STATUS_KEYS = {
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

function occurrenceBadgeClasses(status: ScheduledOccurrenceStatus): string {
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

function OccurrenceStatusBadge({ occurrence }: { readonly occurrence: ScheduledOccurrence }): ReactElement {
  const { t } = useTranslation();
  const isError =
    occurrence.status === 'failed' ||
    occurrence.status === 'blocked' ||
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

function formatTrigger(job: ScheduledJobItem, t: TFunction): string {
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

function formatScheduledTime(timestamp: number, timezone: string | null): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
    ...(timezone !== null ? { timeZone: timezone } : {}),
  }).format(timestamp);
}

interface ScheduledJobCardProps {
  readonly job: ScheduledJobItem;
  readonly busy: boolean;
  readonly gatewayOnline: boolean;
  readonly onRunNow: (job: ScheduledJobItem) => void;
  readonly onToggle: (job: ScheduledJobItem) => void;
  readonly onDelete: (job: ScheduledJobItem) => void;
  readonly onOpenOccurrence?: ((job: ScheduledJobItem, occurrence: ScheduledOccurrence) => void) | undefined;
}

function swarmPolicyKey(
  action: ScheduledJobItem['action'],
): 'admin.scheduled.policyWriteLease' | 'admin.scheduled.policyReadOnly' | null {
  if (action === null || action.kind !== 'swarm') return null;
  const writeMode =
    action.request.approval_mode === 'approve_for_me' ||
    action.request.approval_mode === 'full_access';
  return writeMode ? 'admin.scheduled.policyWriteLease' : 'admin.scheduled.policyReadOnly';
}

function ScheduledJobFooter({
  job,
  onOpenOccurrence,
}: {
  readonly job: ScheduledJobItem;
  readonly onOpenOccurrence?: ((job: ScheduledJobItem, occurrence: ScheduledOccurrence) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const occurrence = job.lastOccurrence;
  const tz = job.trigger?.timezone ?? null;
  const nextRunText =
    job.enabled && job.nextRunAtMs !== null
      ? t('admin.scheduled.nextRun', { time: formatScheduledTime(job.nextRunAtMs, tz) })
      : null;

  return (
    <div className="pt-2.5 border-t border-[var(--card-border)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
      <div className="flex flex-wrap items-center gap-2">
        <span>{t('admin.scheduled.workspaceLabel')} <strong className="font-medium text-[var(--foreground)]">{job.workspaceName}</strong></span>
        {nextRunText !== null ? (
          <span className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
            · {nextRunText}
          </span>
        ) : null}
      </div>
      {occurrence !== null ? (
        <div className="flex flex-wrap items-center gap-2">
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
                <span className="font-mono underline underline-offset-2">{occurrence.executionId.slice(0, 12)}</span>
                <ExternalLinkIcon className="w-3 h-3 shrink-0" />
              </button>
            ) : (
              <span className="font-mono text-[11px]">{occurrence.executionId}</span>
            )
          ) : null}
          {occurrence.error !== null ? (
            <span className="text-[var(--error)]">· {occurrence.error}</span>
          ) : null}
        </div>
      ) : job.lastRunStatus !== null ? (
        <span>{t('admin.scheduled.lastRunStatus', { status: job.lastRunStatus })}</span>
      ) : nextRunText === null ? (
        <span>{t('admin.scheduled.noRunsYet')}</span>
      ) : null}
    </div>
  );
}

function ScheduledJobCard(props: ScheduledJobCardProps): ReactElement {
  const { t } = useTranslation();
  const { job, busy } = props;
  const runDisabled =
    busy || !props.gatewayOnline || !job.enabled || job.action === null || job.trigger === null;
  const policyKey = swarmPolicyKey(job.action);
  return (
    <article className="p-4 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full shrink-0 ${job.enabled ? 'bg-[var(--success)]' : 'bg-[var(--border)]'}`}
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
            <span className="px-2 py-0.5 rounded-lg bg-[var(--secondary)] font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
              {formatTrigger(job, t)}
            </span>
            {job.skillPackageId !== null ? (
              <span className="px-2 py-0.5 rounded-lg bg-[var(--sidebar)] border border-[var(--card-border)] font-mono text-[11px] text-[var(--link)]">
                ${job.skillPackageId}
              </span>
            ) : null}
          </div>
          <p className="text-xs text-[var(--muted-foreground)] leading-relaxed break-words">{job.promptText}</p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={runDisabled}
            onClick={() => props.onRunNow(job)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--foreground)] text-[var(--background)] text-xs font-medium hover:opacity-90 disabled:opacity-45"
          >
            <PlayIcon className="w-3 h-3" />
            <span>{busy ? t('admin.scheduled.queuing') : t('admin.scheduled.runNow')}</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => props.onToggle(job)}
            className="px-2.5 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] disabled:opacity-45"
          >
            {job.enabled ? t('admin.scheduled.pauseNewRuns') : t('admin.scheduled.enable')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => props.onDelete(job)}
            className="px-2 py-1.5 rounded-xl text-xs text-[var(--muted-foreground)] hover:text-[var(--error)] disabled:opacity-45"
          >
            {t('admin.scheduled.delete')}
          </button>
        </div>
      </div>
      <ScheduledJobFooter job={job} onOpenOccurrence={props.onOpenOccurrence} />
    </article>
  );
}

export function ScheduledView(props: ScheduledViewProps): ReactElement {
  const { t } = useTranslation();
  const [createOpen, setCreateOpen] = useState(false);
  const [busyScheduleId, setBusyScheduleId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeCount = props.schedules.filter((schedule) => schedule.enabled).length;

  const runMutation = async (
    scheduleId: string,
    fallbackMessage: string,
    operation: () => Promise<void>,
  ): Promise<void> => {
    setBusyScheduleId(scheduleId);
    setError(null);
    try {
      await operation();
    } catch (mutationError: unknown) {
      setError(mutationError instanceof Error ? mutationError.message : fallbackMessage);
    } finally {
      setBusyScheduleId(null);
    }
  };

  const handleRefresh = async (): Promise<void> => {
    if (props.onRefreshSchedules === undefined) return;
    setRefreshing(true);
    setError(null);
    try {
      await props.onRefreshSchedules();
    } catch (refreshError: unknown) {
      setError(refreshError instanceof Error ? refreshError.message : t('admin.scheduled.refreshFailed'));
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <section aria-label={t('admin.scheduled.aria')} className="flex-1 overflow-y-auto codex-scroll px-8 py-8">
      <div className="w-full space-y-6">
        <div className="pb-3 border-b border-[var(--card-border)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--foreground)]">{t('pages.scheduledTitle')}</h2>
            <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
              {t('admin.scheduled.subtitle')}{' '}
              {props.activeWorkspaceName.trim().length > 0
                ? <span>{props.activeWorkspaceName}</span>
                : <span>{t('admin.scheduled.allWorkspaces')}</span>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-full bg-[var(--secondary)] text-xs tabular-nums text-[var(--muted-foreground)]">
              {props.gatewayOnline ? t('admin.scheduled.activeCount', { n: activeCount }) : t('admin.scheduled.gatewayDisconnected')}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs ${
                props.gatewayOnline
                  ? 'bg-[var(--success)]/12 text-[var(--success)]'
                  : 'bg-[var(--secondary)] text-[var(--muted-foreground)]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full ${
                  props.gatewayOnline ? 'bg-[var(--success)]' : 'bg-[var(--muted-foreground)]'
                }`}
              />
              <span>{props.gatewayOnline ? t('admin.scheduled.daemonUnattended') : t('admin.scheduled.gatewayWaiting')}</span>
            </span>
            {props.onRefreshSchedules !== undefined ? (
              <button
                type="button"
                disabled={!props.gatewayOnline || refreshing}
                onClick={() => void handleRefresh()}
                aria-label={t('admin.scheduled.refreshAria')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] disabled:opacity-45"
              >
                <RefreshIcon className="w-3.5 h-3.5" />
                <span>{refreshing ? t('admin.scheduled.refreshing') : t('common.refresh')}</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => { setCreateOpen((previous) => !previous); setError(null); }}
              disabled={!props.gatewayOnline}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--foreground)] text-[var(--background)] text-xs font-medium hover:opacity-90 disabled:opacity-45"
            >
              <PlusIcon className="w-3.5 h-3.5" />
              <span>{t('admin.scheduled.newSchedule')}</span>
            </button>
          </div>
        </div>

        {createOpen ? (
          <ScheduledCreateForm
            activeWorkspaceId={props.activeWorkspaceId}
            activeWorkspaceName={props.activeWorkspaceName}
            activeWorkspacePath={props.activeWorkspacePath}
            activeWorkspaceScope={props.activeWorkspaceScope}
            skillPackages={props.skillPackages}
            defaultSelection={props.defaultSelection}
            defaultChatApprovalMode={props.defaultChatApprovalMode}
            defaultSwarmApprovalMode={props.defaultSwarmApprovalMode}
            defaultSwarmCount={props.defaultSwarmCount}
            defaultSwarmSlots={props.defaultSwarmSlots}
            excludedModelIds={props.excludedModelIds}
            onCreateSchedule={props.onCreateSchedule}
            onClose={() => setCreateOpen(false)}
          />
        ) : null}

        {error !== null ? (
          <p role="alert" className="text-xs text-[var(--error)]">{error}</p>
        ) : null}

        {props.schedules.length === 0 ? (
          <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-6 text-center space-y-3">
            <div className="w-9 h-9 mx-auto rounded-xl bg-[var(--secondary)] flex items-center justify-center text-[var(--muted-foreground)]">
              <ScheduledIcon className="w-4 h-4" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-medium text-[var(--foreground)]">{t('admin.scheduled.emptyTitle')}</h3>
              <p className="text-xs text-[var(--muted-foreground)] max-w-md mx-auto">{t('admin.scheduled.emptyBody')}</p>
            </div>
          </div>
        ) : (
          <div className="space-y-3" data-testid="scheduled-jobs-list">
            {props.schedules.map((job) => (
              <ScheduledJobCard
                key={job.scheduleId}
                job={job}
                busy={busyScheduleId === job.scheduleId}
                gatewayOnline={props.gatewayOnline}
                onRunNow={(target) =>
                  void runMutation(target.scheduleId, t('admin.scheduled.runFailed'), () =>
                    props.onRunScheduleNow(target.scheduleId, createRequestId()),
                  )
                }
                onToggle={(target) =>
                  void runMutation(target.scheduleId, t('admin.scheduled.toggleFailed'), () =>
                    props.onToggleSchedule(target.scheduleId, !target.enabled),
                  )
                }
                onDelete={(target) =>
                  void runMutation(target.scheduleId, t('admin.scheduled.deleteFailed'), () =>
                    props.onDeleteSchedule(target.scheduleId),
                  )
                }
                onOpenOccurrence={props.onOpenOccurrence}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
