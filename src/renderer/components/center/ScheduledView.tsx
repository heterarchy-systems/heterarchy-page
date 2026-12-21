import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { createRequestId } from '../../../shared/ids';
import { GatewayHttpError } from '../../api/gatewayErrors';
import type {
  ComposerAgentSlotSpec,
  ComposerApprovalMode,
} from '../../api/runComposerDag';
import type { ScheduledModelSelection } from '../../api/scheduledActionBuilder';
import type {
  CreateScheduleRequest,
  ForgeWorkspaceScope,
  ScheduleApprovalDecision,
  ScheduleOccurrenceResolution,
  ScheduledJobItem,
  ScheduledOccurrence,
  SkillPackageItem,
  UpdateScheduleRequest,
} from '../../api/types';
import {
  PlusIcon,
  RefreshIcon,
  ScheduledIcon,
} from '../icons/MonolineIcons';
import type { AgentProfileView, ApprovalMode } from '../types/uiModels';
import { ScheduledCeoApprovalQueue } from './ScheduledCeoApprovalQueue';
import { ScheduledCreateForm } from './ScheduledCreateForm';
import type { ScheduleOrganizationSource, ScheduleTeamTarget } from './scheduledFormHelpers';
import { ScheduledJobCard } from './ScheduledJobCard';

export interface ScheduledViewProps {
  readonly gatewayOnline: boolean;
  readonly activeWorkspaceId: string | null;
  readonly activeWorkspaceName: string;
  readonly activeWorkspacePath: string | null;
  readonly activeWorkspaceScope: ForgeWorkspaceScope | null;
  readonly schedules: readonly ScheduledJobItem[];
  /** Schedules whose workspace is null or matches no listed project: kept reachable to pause or delete. */
  readonly outsideSchedules: readonly ScheduledJobItem[];
  readonly skillPackages: readonly SkillPackageItem[];
  readonly organizationSource?: ScheduleOrganizationSource | undefined;
  readonly profiles?: readonly AgentProfileView[] | undefined;
  /** Schedule to bring into view after it is present; consumed once per mounted view. */
  readonly focusScheduleId?: string | null | undefined;
  /** Opens the create form preselected with this organization team (from a team card). */
  readonly initialCreateTarget?: ScheduleTeamTarget | null | undefined;
  /** Incrementing nonce from column-2 `+ 새 스케줄` action to open the create form. */
  readonly openCreateNonce?: number | undefined;
  readonly defaultSelection: ScheduledModelSelection;
  readonly defaultChatApprovalMode: ApprovalMode;
  readonly defaultDagApprovalMode: ComposerApprovalMode;
  readonly defaultDagCount: number;
  readonly defaultDagSlots: readonly ComposerAgentSlotSpec[];
  readonly excludedModelIds: readonly string[];
  readonly onRefreshSchedules?: (() => Promise<void>) | undefined;
  readonly onCreateSchedule: (request: CreateScheduleRequest) => Promise<void>;
  readonly onUpdateSchedule?: (
    (scheduleId: string, request: UpdateScheduleRequest) => Promise<void>
  ) | undefined;
  readonly onDecideScheduleApproval?: (
    (scheduleId: string, decision: ScheduleApprovalDecision) => Promise<void>
  ) | undefined;
  readonly onResolveScheduleOccurrence?: (
    (
      occurrenceId: string,
      resolution: ScheduleOccurrenceResolution,
      note?: string | null,
    ) => Promise<void>
  ) | undefined;
  readonly onToggleSchedule: (scheduleId: string, enabled: boolean) => Promise<void>;
  readonly onRunScheduleNow: (scheduleId: string, requestId: string) => Promise<void>;
  readonly onDeleteSchedule: (scheduleId: string) => Promise<void>;
  readonly onOpenOccurrence?: (
    (job: ScheduledJobItem, occurrence: ScheduledOccurrence) => void
  ) | undefined;
}

type FormModalState =
  | { readonly mode: 'closed' }
  | { readonly mode: 'create'; readonly initialTarget: ScheduleTeamTarget | null }
  | { readonly mode: 'edit'; readonly job: ScheduledJobItem };

export function ScheduledView(props: ScheduledViewProps): ReactElement {
  const { t } = useTranslation();
  const scheduleViewRef = useRef<HTMLElement | null>(null);
  const focusedScheduleIdRef = useRef<string | null>(null);
  const [formState, setFormState] = useState<FormModalState>(() =>
    props.initialCreateTarget !== undefined && props.initialCreateTarget !== null
      ? { mode: 'create', initialTarget: props.initialCreateTarget }
      : { mode: 'closed' },
  );
  const lastCreateNonceRef = useRef<number>(props.openCreateNonce ?? 0);
  useEffect(() => {
    const nonce = props.openCreateNonce ?? 0;
    if (nonce > lastCreateNonceRef.current) {
      lastCreateNonceRef.current = nonce;
      setFormState({ mode: 'create', initialTarget: null });
    }
  }, [props.openCreateNonce]);
  const [busyScheduleId, setBusyScheduleId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A request id means replay the same command. Null means a definite rejection still needs readback.
  const [attempts, setAttempts] = useState<ReadonlyMap<string, string | null>>(() => new Map());

  useEffect(() => {
    const scheduleId = props.focusScheduleId ?? null;
    const view = scheduleViewRef.current;
    if (scheduleId === null || view === null || focusedScheduleIdRef.current === scheduleId) {
      return;
    }
    let target: HTMLElement | null = null;
    for (const candidate of view.querySelectorAll<HTMLElement>('[data-schedule-focus-id]')) {
      if (candidate.getAttribute('data-schedule-focus-id') === scheduleId) {
        target = candidate;
        break;
      }
    }
    if (target === null) return;
    const scrollIntoView: unknown = Reflect.get(target, 'scrollIntoView');
    if (typeof scrollIntoView === 'function') {
      Reflect.apply(scrollIntoView, target, [{ block: 'nearest' }]);
    }
    target.focus({ preventScroll: true });
    focusedScheduleIdRef.current = scheduleId;
  }, [props.focusScheduleId, props.schedules, props.outsideSchedules]);

  const activeCount = useMemo(
    () => props.schedules.filter((schedule) => schedule.enabled).length,
    [props.schedules],
  );
  const pendingApprovalSchedules = useMemo(
    () =>
      props.schedules.filter(
        (schedule) => schedule.approvalState === 'pending_ceo_approval',
      ),
    [props.schedules],
  );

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
  const rememberAttempt = (scheduleId: string, value: string | null | undefined): void => {
    setAttempts((previous) => {
      const next = new Map(previous);
      if (value === undefined) next.delete(scheduleId);
      else next.set(scheduleId, value);
      return next;
    });
  };
  const runScheduleNow = ({ scheduleId }: ScheduledJobItem): void =>
    void runMutation(scheduleId, t('admin.scheduled.runFailed'), async () => {
      const requestId = attempts.get(scheduleId) ?? createRequestId();
      try {
        await props.onRunScheduleNow(scheduleId, requestId);
        rememberAttempt(scheduleId, undefined);
      } catch (cause: unknown) {
        if (!(cause instanceof GatewayHttpError) || cause.status < 400 || cause.status >= 500 || cause.status === 408) {
          rememberAttempt(scheduleId, requestId);
          throw cause;
        }
        rememberAttempt(scheduleId, null);
        if (props.onRefreshSchedules === undefined) {
          throw new Error(t('admin.scheduled.runReconciliationRequired'), { cause });
        }
        try {
          await props.onRefreshSchedules();
        } catch (refreshError: unknown) {
          throw new Error(t('admin.scheduled.runReconciliationFailed'), { cause: refreshError });
        }
        rememberAttempt(scheduleId, undefined);
        throw cause;
      }
    });
  const toggleSchedule = (target: ScheduledJobItem): void =>
    void runMutation(target.scheduleId, t('admin.scheduled.toggleFailed'), () =>
      props.onToggleSchedule(target.scheduleId, !target.enabled),
    );
  const deleteSchedule = (target: ScheduledJobItem): void =>
    void runMutation(target.scheduleId, t('admin.scheduled.deleteFailed'), () => props.onDeleteSchedule(target.scheduleId));

  const handleRefresh = async (): Promise<void> => {
    if (props.onRefreshSchedules === undefined) return;
    setRefreshing(true);
    setError(null);
    try {
      await props.onRefreshSchedules();
      setAttempts((previous) => {
        const next = new Map(previous);
        for (const [id, requestId] of attempts) {
          if (requestId === null && next.get(id) === null) next.delete(id);
        }
        return next;
      });
    } catch (refreshError: unknown) {
      setError(
        refreshError instanceof Error
          ? refreshError.message
          : t('admin.scheduled.refreshFailed'),
      );
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <section
      ref={scheduleViewRef}
      aria-label={t('admin.scheduled.aria')}
      className="flex-1 overflow-y-auto codex-scroll px-8 py-8"
    >
      <div className="w-full space-y-6">
        <div className="pb-3 border-b border-[var(--card-border)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--foreground)]">
              {t('pages.scheduledTitle')}
            </h2>
            <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
              {t('admin.scheduled.subtitle')}{' '}
              {props.activeWorkspaceName.trim().length > 0 ? (
                <span>{props.activeWorkspaceName}</span>
              ) : (
                <span>{t('admin.scheduled.allWorkspaces')}</span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-full bg-[var(--secondary)] text-xs tabular-nums text-[var(--muted-foreground)]">
              {props.gatewayOnline
                ? t('admin.scheduled.activeCount', { n: activeCount })
                : t('admin.scheduled.gatewayDisconnected')}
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
              <span>
                {props.gatewayOnline
                  ? t('admin.scheduled.daemonUnattended')
                  : t('admin.scheduled.gatewayWaiting')}
              </span>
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
              onClick={() => {
                setFormState((prev) =>
                  prev.mode === 'create' ? { mode: 'closed' } : { mode: 'create', initialTarget: null },
                );
                setError(null);
              }}
              disabled={!props.gatewayOnline}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--foreground)] text-[var(--background)] text-xs font-medium hover:opacity-90 disabled:opacity-45"
            >
              <PlusIcon className="w-3.5 h-3.5" />
              <span>{t('admin.scheduled.newSchedule')}</span>
            </button>
          </div>
        </div>

        {props.onDecideScheduleApproval !== undefined ? (
          <ScheduledCeoApprovalQueue
            pendingSchedules={pendingApprovalSchedules}
            busyScheduleId={busyScheduleId}
            gatewayOnline={props.gatewayOnline}
            onDecideApproval={(scheduleId, decision) =>
              void runMutation(scheduleId, t('admin.scheduled.approvalFailed'), async () => {
                await props.onDecideScheduleApproval?.(scheduleId, decision);
              })
            }
            onEditSchedule={(job) => {
              setFormState({ mode: 'edit', job });
              setError(null);
            }}
            targetDirectory={props.organizationSource}
          />
        ) : null}

        {formState.mode !== 'closed' ? (
          <ScheduledCreateForm
            key={
              formState.mode === 'edit'
                ? `edit:${formState.job.scheduleId}:${String(formState.job.updatedAtMs)}`
                : `create:${formState.initialTarget?.teamId ?? 'general'}`
            }
            activeWorkspaceId={props.activeWorkspaceId}
            activeWorkspaceName={props.activeWorkspaceName}
            activeWorkspacePath={props.activeWorkspacePath}
            activeWorkspaceScope={props.activeWorkspaceScope}
            skillPackages={props.skillPackages}
            organizationSource={props.organizationSource}
            profiles={props.profiles}
            initialTarget={formState.mode === 'create' ? formState.initialTarget : null}
            editingJob={formState.mode === 'edit' ? formState.job : null}
            defaultSelection={props.defaultSelection}
            defaultChatApprovalMode={props.defaultChatApprovalMode}
            defaultDagApprovalMode={props.defaultDagApprovalMode}
            defaultDagCount={props.defaultDagCount}
            defaultDagSlots={props.defaultDagSlots}
            excludedModelIds={props.excludedModelIds}
            onCreateSchedule={props.onCreateSchedule}
            onUpdateSchedule={props.onUpdateSchedule}
            onClose={() => setFormState({ mode: 'closed' })}
          />
        ) : null}

        {error !== null ? (
          <p role="alert" className="text-xs text-[var(--error)]">
            {error}
          </p>
        ) : null}

        {props.schedules.length === 0 ? (
          <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-6 text-center space-y-3">
            <div className="w-9 h-9 mx-auto rounded-xl bg-[var(--secondary)] flex items-center justify-center text-[var(--muted-foreground)]">
              <ScheduledIcon className="w-4 h-4" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-medium text-[var(--foreground)]">
                {t('admin.scheduled.emptyTitle')}
              </h3>
              <p className="text-xs text-[var(--muted-foreground)] max-w-md mx-auto">
                {t('admin.scheduled.emptyBody')}
              </p>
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
                targetDirectory={props.organizationSource}
                runNowRetrying={typeof attempts.get(job.scheduleId) === 'string'}
                runNowBlockedReason={
                  attempts.get(job.scheduleId) === null
                    ? t('admin.scheduled.runReconciliationRequired')
                    : null
                }
                onRunNow={runScheduleNow}
                onToggle={toggleSchedule}
                onEdit={(target) => {
                  setFormState({ mode: 'edit', job: target });
                  setError(null);
                }}
                onDelete={deleteSchedule}
                onOpenOccurrence={props.onOpenOccurrence}
                onResolveOccurrence={
                  props.onResolveScheduleOccurrence !== undefined
                    ? (occurrenceId, resolution) =>
                        void runMutation(job.scheduleId, t('admin.scheduled.resolveFailed'), async () => {
                          await props.onResolveScheduleOccurrence?.(
                            occurrenceId,
                            resolution,
                            null,
                          );
                        })
                    : undefined
                }
              />
            ))}
          </div>
        )}

        <OutsideSchedules
          jobs={props.outsideSchedules}
          busyScheduleId={busyScheduleId}
          gatewayOnline={props.gatewayOnline}
          onToggle={toggleSchedule}
          onDelete={deleteSchedule}
        />
      </div>
    </section>
  );
}

/** 프로젝트 밖 스케줄: shown only while any exist; pause/resume and delete only. */
function OutsideSchedules(props: {
  readonly jobs: readonly ScheduledJobItem[];
  readonly busyScheduleId: string | null;
  readonly gatewayOnline: boolean;
  readonly onToggle: (job: ScheduledJobItem) => void;
  readonly onDelete: (job: ScheduledJobItem) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (props.jobs.length === 0) return null;
  return (
    <section aria-labelledby="outside-schedules-title" data-testid="outside-schedules" className="space-y-3">
      <h3 id="outside-schedules-title" className="text-xs font-medium text-[var(--muted-foreground)]">
        {t('admin.scheduled.outsideTitle')}
      </h3>
      {props.jobs.map((job) => (
        <ScheduledJobCard
          key={job.scheduleId}
          job={job}
          busy={props.busyScheduleId === job.scheduleId}
          gatewayOnline={props.gatewayOnline}
          onToggle={props.onToggle}
          onDelete={props.onDelete}
        />
      ))}
    </section>
  );
}
