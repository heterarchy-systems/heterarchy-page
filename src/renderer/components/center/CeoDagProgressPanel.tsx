import { useEffect, useState, useSyncExternalStore, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { parseActivityId, parseGoalId, parseWorkspaceId } from '../../../shared/ids';
import type { GatewayClient } from '../../api/gatewayClient';
import type {
  ForgeActivityProjection,
  ForgeDashboardScope,
  ForgeDagProgressResponse,
  ForgeGoal,
  RegisteredWorkspaceScope,
} from '../../api/types';
import { i18n } from '../../i18n';
import type { RealtimeSyncStore } from '../../stores/realtimeSyncStore';
import { TW_CARD } from '../../styles/twTokens';

interface CeoDagProgressPanelProps {
  readonly client: GatewayClient;
  readonly realtimeStore: RealtimeSyncStore;
  readonly workspaceId: string | null;
}

interface ActivitySnapshot {
  readonly scope: ForgeDashboardScope;
  readonly activities: readonly ForgeActivityProjection[];
}

type ActivitySource =
  | { readonly kind: 'loading' }
  | { readonly kind: 'scope_missing' }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'ready'; readonly snapshot: ActivitySnapshot };

type LoadState<Value> =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'empty' }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'ready'; readonly value: Value };

function dashboardScope(scope: RegisteredWorkspaceScope): ForgeDashboardScope {
  return {
    workspaceId: scope.workspaceId,
    locationId: scope.locationId,
    locationRevision: scope.locationRevision,
    workspaceRevision: scope.workspaceRevision,
    locator: scope.locator,
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : i18n.t('organization.dagProgress.requestFailed');
}

function isAborted(signal: AbortSignal): boolean {
  return signal.aborted;
}

function nodeStatusLabel(status: ForgeDagProgressResponse['nodes'][number]['status']): string {
  switch (status) {
    case 'pending':
      return 'PENDING';
    case 'running':
      return 'RUNNING';
    case 'stopped':
      return 'STOPPED';
    case 'verified':
      return 'VERIFIED';
    case 'failed':
      return 'FAILED';
    case 'unknown':
      return 'UNKNOWN';
  }
}

function sourceStateLabel(state: ForgeDagProgressResponse['sourceState']): string {
  switch (state) {
    case 'current':
      return 'CURRENT';
    case 'stale':
      return 'STALE';
    case 'unknown':
      return 'UNKNOWN';
  }
}

function canonicalStatusLabel(status: ForgeDagProgressResponse['canonical']['status']): string {
  switch (status) {
    case 'pending':
      return 'PENDING';
    case 'settled':
      return 'SETTLED';
    case 'unknown':
      return 'UNKNOWN';
  }
}

export function CeoDagProgressPanel({
  client,
  realtimeStore,
  workspaceId,
}: CeoDagProgressPanelProps): ReactElement {
  const { t } = useTranslation();
  const realtimeState = useSyncExternalStore(
    realtimeStore.subscribe,
    realtimeStore.getSnapshot,
  );
  const realtimeKey =
    workspaceId !== null && realtimeState.workspaceId === workspaceId
      ? `${String(realtimeState.lastCursor?.epoch ?? 0)}:${String(
          realtimeState.lastCursor?.sequence ?? 0,
        )}:${String(realtimeState.resyncGeneration)}`
      : 'inactive';
  const [activityRetry, setActivityRetry] = useState(0);
  const [goalRetry, setGoalRetry] = useState(0);
  const [progressRetry, setProgressRetry] = useState(0);
  const [activitySource, setActivitySource] = useState<ActivitySource>({ kind: 'loading' });
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [goalSource, setGoalSource] = useState<
    LoadState<{
      readonly activityId: ForgeActivityProjection['activity_id'];
      readonly goals: readonly ForgeGoal[];
    }>
  >({ kind: 'idle' });
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [progress, setProgress] = useState<LoadState<ForgeDagProgressResponse>>({ kind: 'idle' });

  useEffect(() => {
    const controller = new AbortController();
    let inFlight = false;

    const refreshActivities = async (): Promise<void> => {
      if (inFlight) {
        return;
      }
      if (workspaceId === null) {
        setActivitySource({ kind: 'scope_missing' });
        setSelectedActivityId(null);
        setSelectedGoalId(null);
        return;
      }
      inFlight = true;
      setActivitySource({ kind: 'loading' });
      setGoalSource({ kind: 'idle' });
      setProgress({ kind: 'idle' });
      try {
        const parsedWorkspaceId = parseWorkspaceId(workspaceId);
        const scopes = await client.listWorkspaceScopes(controller.signal);
        if (isAborted(controller.signal)) {
          return;
        }
        const matches = scopes.filter(
          (scope) => scope.active && scope.workspaceId === parsedWorkspaceId,
        );
        if (matches.length > 1) {
          setActivitySource({
            kind: 'error',
            message: i18n.t('organization.dagProgress.multipleScopes'),
          });
          setSelectedActivityId(null);
          setSelectedGoalId(null);
          return;
        }
        const registeredScope = scopes.find(
          (scope) => scope.active && scope.workspaceId === parsedWorkspaceId,
        );
        if (registeredScope === undefined) {
          setActivitySource({ kind: 'scope_missing' });
          setSelectedActivityId(null);
          setSelectedGoalId(null);
          return;
        }
        const scope = dashboardScope(registeredScope);
        const activityResult = await client.listForgeActivities(
          {
            locator: scope.locator,
            workspace_id: scope.workspaceId,
            workspace_revision: scope.workspaceRevision,
            limit: 100,
          },
          controller.signal,
        );
        if (isAborted(controller.signal)) {
          return;
        }
        const snapshot: ActivitySnapshot = {
          scope,
          activities: activityResult.activities,
        };
        setProgress({ kind: 'idle' });
        setActivitySource({ kind: 'ready', snapshot });
        setSelectedActivityId((current) => {
          if (
            current !== null &&
            activityResult.activities.some((activity) => activity.activity_id === current)
          ) {
            return current;
          }
          return activityResult.activities.length === 1
            ? activityResult.activities[0]?.activity_id ?? null
            : null;
        });
      } catch (error: unknown) {
        if (!isAborted(controller.signal)) {
          setActivitySource({ kind: 'error', message: errorMessage(error) });
          setGoalSource({ kind: 'idle' });
          setProgress({ kind: 'idle' });
          setSelectedActivityId(null);
          setSelectedGoalId(null);
        }
      } finally {
        inFlight = false;
      }
    };

    void refreshActivities();
    const intervalId = window.setInterval(() => {
      void refreshActivities();
    }, 30_000);
    return () => {
      controller.abort();
      window.clearInterval(intervalId);
    };
  }, [activityRetry, client, realtimeKey, workspaceId]);

  const selectedActivity =
    activitySource.kind === 'ready'
      ? activitySource.snapshot.activities.find(
          (activity) => activity.activity_id === selectedActivityId,
        )
      : undefined;

  useEffect(() => {
    if (
      activitySource.kind !== 'ready' ||
      selectedActivityId === null ||
      selectedActivity === undefined
    ) {
      return undefined;
    }

    const controller = new AbortController();
    const activityId = parseActivityId(selectedActivityId);
    const loadGoals = async (): Promise<void> => {
      try {
        const response = await client.listForgeGoals(
          {
            scope: activitySource.snapshot.scope,
            sessionId: null,
            activityId,
            limit: 100,
          },
          controller.signal,
        );
        if (isAborted(controller.signal)) {
          return;
        }
        setProgress({ kind: 'idle' });
        setGoalSource(
          response.goals.length === 0
            ? { kind: 'empty' }
            : { kind: 'ready', value: { activityId, goals: response.goals } },
        );
        setSelectedGoalId((current) => {
          if (current !== null && response.goals.some((goal) => goal.goalId === current)) {
            return current;
          }
          return response.goals.length === 1 ? response.goals[0]?.goalId ?? null : null;
        });
      } catch (error: unknown) {
        if (!isAborted(controller.signal)) {
          setGoalSource({ kind: 'error', message: errorMessage(error) });
          setProgress({ kind: 'idle' });
          setSelectedGoalId(null);
        }
      }
    };
    void loadGoals();
    return () => {
      controller.abort();
    };
  }, [activitySource, client, goalRetry, selectedActivity, selectedActivityId]);

  const selectedGoal =
    goalSource.kind === 'ready' && selectedActivity !== undefined &&
    goalSource.value.activityId === selectedActivity.activity_id
      ? goalSource.value.goals.find((goal) => goal.goalId === selectedGoalId)
      : undefined;
  const goals =
    goalSource.kind === 'ready' &&
    selectedActivity !== undefined &&
    goalSource.value.activityId === selectedActivity.activity_id
      ? goalSource.value.goals
      : [];
  const isGoalLoading =
    goalSource.kind === 'loading' ||
    (goalSource.kind === 'idle' && selectedActivity !== undefined && selectedActivityId !== null) ||
    (goalSource.kind === 'ready' &&
      selectedActivity !== undefined &&
      goalSource.value.activityId !== selectedActivity.activity_id);

  useEffect(() => {
    if (
      activitySource.kind !== 'ready' ||
      selectedActivity === undefined ||
      selectedActivityId === null ||
      goalSource.kind !== 'ready' ||
      goalSource.value.activityId !== selectedActivity.activity_id ||
      selectedGoalId === null ||
      selectedGoal === undefined
    ) {
      return undefined;
    }

    const controller = new AbortController();
    let inFlight = false;
    const refreshProgress = async (): Promise<void> => {
      if (inFlight) {
        return;
      }
      inFlight = true;
      setProgress({ kind: 'loading' });
      try {
        const response = await client.readForgeDagProgress(
          {
            scope: activitySource.snapshot.scope,
            sessionId: null,
            activityId: parseActivityId(selectedActivityId),
            goalId: parseGoalId(selectedGoalId),
          },
          controller.signal,
        );
        if (!isAborted(controller.signal)) {
          setProgress({ kind: 'ready', value: response });
        }
      } catch (error: unknown) {
        if (!isAborted(controller.signal)) {
          setProgress({ kind: 'error', message: errorMessage(error) });
        }
      } finally {
        inFlight = false;
      }
    };

    void refreshProgress();
    const intervalId = window.setInterval(() => {
      void refreshProgress();
    }, 15_000);
    return () => {
      controller.abort();
      window.clearInterval(intervalId);
    };
  }, [
    activitySource,
    client,
    progressRetry,
    realtimeKey,
    selectedActivity,
    selectedActivityId,
    goalSource,
    selectedGoal,
    selectedGoalId,
  ]);

  const activities = activitySource.kind === 'ready' ? activitySource.snapshot.activities : [];

  return (
    <section
      aria-label={t('organization.dagProgress.aria')}
      data-testid="ceo-dag-progress-panel"
      className={`${TW_CARD} min-w-0 p-5 space-y-4`}
    >
      <header className="space-y-1">
        <h4 className="text-sm font-semibold text-[var(--foreground)]">{t('organization.dagProgress.title')}</h4>
        <p className="text-xs text-[var(--muted-foreground)]">{t('organization.dagProgress.subtitle')}</p>
      </header>

      {activitySource.kind === 'loading' ? (
        <p role="status" className="text-xs text-[var(--muted-foreground)]">{t('organization.dagProgress.loadingActivities')}</p>
      ) : null}
      {activitySource.kind === 'scope_missing' ? (
        <p className="text-xs text-[var(--muted-foreground)]">
          {t(workspaceId === null ? 'organization.dagProgress.selectWorkspace' : 'organization.dagProgress.noScope')}
        </p>
      ) : null}
      {activitySource.kind === 'error' ? (
        <div role="alert" className="space-y-2 text-xs text-[var(--error)]">
          <p>{t('organization.dagProgress.activityError', { message: activitySource.message })}</p>
          <button
            type="button"
            className="px-3 py-1.5 rounded-xl border border-[var(--card-border)] text-[var(--foreground)]"
            onClick={() => {
              setGoalSource({ kind: 'idle' });
              setProgress({ kind: 'idle' });
              setActivityRetry((value) => value + 1);
            }}
          >
            {t('organization.dagProgress.reloadActivities')}
          </button>
        </div>
      ) : null}

      {activitySource.kind === 'ready' ? (
        <div className="space-y-3">
          {activities.length === 0 ? (
            <p className="text-xs text-[var(--muted-foreground)]">{t('organization.dagProgress.noActivities')}</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <label className="min-w-0 space-y-1">
                <span className="block text-xs font-medium text-[var(--foreground)]">{t('organization.dagProgress.activityLabel')}</span>
              <select
                  aria-label={t('organization.dagProgress.activitySelectAria')}
                  data-testid="ceo-dag-activity-select"
                  value={selectedActivityId ?? ''}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setGoalSource({ kind: 'idle' });
                    setProgress({ kind: 'idle' });
                    setSelectedGoalId(null);
                    setSelectedActivityId(value.length > 0 ? parseActivityId(value) : null);
                  }}
                  className="w-full min-w-0 rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-2 text-xs text-[var(--foreground)]"
                >
                  {activities.length !== 1 ? <option value="">{t('organization.dagProgress.chooseActivity')}</option> : null}
                  {activities.map((activity) => (
                    <option key={activity.activity_id} value={activity.activity_id}>
                      {`${activity.activity_id} · ${activity.state} / ${activity.liveness}`}
                    </option>
                  ))}
                </select>
              </label>

              <label className="min-w-0 space-y-1">
                <span className="block text-xs font-medium text-[var(--foreground)]">{t('organization.dagProgress.goalLabel')}</span>
                <select
                  aria-label={t('organization.dagProgress.goalSelectAria')}
                  data-testid="ceo-dag-goal-select"
                  disabled={selectedActivityId === null || isGoalLoading || goalSource.kind !== 'ready'}
                  value={selectedGoalId ?? ''}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setProgress({ kind: 'idle' });
                    setSelectedGoalId(value.length > 0 ? parseGoalId(value) : null);
                  }}
                  className="w-full min-w-0 rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-2 text-xs text-[var(--foreground)] disabled:opacity-60"
                >
                  {goals.length !== 1 ? <option value="">{t('organization.dagProgress.chooseGoal')}</option> : null}
                  {goals.map((goal) => (
                    <option key={goal.goalId} value={goal.goalId}>
                      {`${goal.objective} · ${goal.status.kind} · ${goal.goalId}`}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {isGoalLoading ? (
            <p role="status" className="text-xs text-[var(--muted-foreground)]">{t('organization.dagProgress.loadingGoals')}</p>
          ) : null}
          {goalSource.kind === 'idle' && selectedActivityId === null && activities.length > 1 ? (
            <p className="text-xs text-[var(--muted-foreground)]">{t('organization.dagProgress.multipleActivities')}</p>
          ) : null}
          {goalSource.kind === 'empty' ? (
            <p className="text-xs text-[var(--muted-foreground)]">{t('organization.dagProgress.noGoals')}</p>
          ) : null}
          {goalSource.kind === 'error' ? (
            <div role="alert" className="space-y-2 text-xs text-[var(--error)]">
              <p>{t('organization.dagProgress.goalError', { message: goalSource.message })}</p>
              <button
                type="button"
                className="px-3 py-1.5 rounded-xl border border-[var(--card-border)] text-[var(--foreground)]"
                onClick={() => {
                  setGoalSource({ kind: 'idle' });
                  setProgress({ kind: 'idle' });
                  setGoalRetry((value) => value + 1);
                }}
              >
                {t('organization.dagProgress.reloadGoals')}
              </button>
            </div>
          ) : null}
          {goalSource.kind === 'ready' && selectedGoalId === null && goals.length > 1 ? (
            <p className="text-xs text-[var(--muted-foreground)]">{t('organization.dagProgress.multipleGoals')}</p>
          ) : null}
          {goalSource.kind === 'ready' && goals.length === 1 ? (
            <p className="break-words text-xs text-[var(--muted-foreground)]">
              {t('organization.dagProgress.onlyGoal', { objective: goals[0]?.objective ?? '' })}
            </p>
          ) : null}
        </div>
      ) : null}

      {progress.kind === 'loading' ? (
        <p role="status" className="text-xs text-[var(--muted-foreground)]">{t('organization.dagProgress.loadingProgress')}</p>
      ) : null}
      {progress.kind === 'idle' && selectedGoalId === null && goalSource.kind === 'ready' ? (
        <p className="text-xs text-[var(--muted-foreground)]">{t('organization.dagProgress.noGoalSelected')}</p>
      ) : null}
      {progress.kind === 'error' ? (
        <div role="alert" className="space-y-2 text-xs text-[var(--error)]">
          <p>{t('organization.dagProgress.progressError', { message: progress.message })}</p>
          <button
            type="button"
            className="px-3 py-1.5 rounded-xl border border-[var(--card-border)] text-[var(--foreground)]"
            onClick={() => setProgressRetry((value) => value + 1)}
          >
            {t('organization.dagProgress.reloadProgress')}
          </button>
        </div>
      ) : null}

      {progress.kind === 'ready' ? (
        <div data-testid="ceo-dag-progress-result" aria-live="polite" className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--foreground)]">{t('organization.dagProgress.sourceObservation')}</span>
                <span
                  data-testid="ceo-dag-source-state"
                  className="rounded-full bg-[var(--secondary)] px-2.5 py-1 font-mono text-[11px] text-[var(--foreground)]"
                >
                  {sourceStateLabel(progress.value.sourceState)}
                </span>
              </div>
              <dl className="space-y-1 text-[11px] text-[var(--muted-foreground)]">
                <div className="flex flex-wrap justify-between gap-1">
                  <dt>{t('organization.dagProgress.goalRevision')}</dt>
                  <dd>{progress.value.goalRevision === null ? t('organization.dagProgress.unknown') : String(progress.value.goalRevision)}</dd>
                </div>
                <div className="flex flex-wrap justify-between gap-1">
                  <dt>{t('organization.dagProgress.dagRevision')}</dt>
                  <dd>{progress.value.dagRevision === null ? t('organization.dagProgress.unknown') : String(progress.value.dagRevision)}</dd>
                </div>
                <div className="space-y-0.5">
                  <dt>{t('organization.dagProgress.revisionIdentity')}</dt>
                  <dd className="break-all font-mono">{progress.value.revisionId ?? t('organization.dagProgress.unknown')}</dd>
                </div>
              </dl>
            </div>

            <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--foreground)]">{t('organization.dagProgress.canonicalSettlement')}</span>
                <span
                  data-testid="ceo-dag-canonical-status"
                  className={
                    progress.value.canonical.status === 'settled'
                      ? 'rounded-full bg-[var(--success-soft)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--success)]'
                      : 'rounded-full bg-[var(--secondary)] px-2.5 py-1 font-mono text-[11px] text-[var(--foreground)]'
                  }
                >
                  {canonicalStatusLabel(progress.value.canonical.status)}
                </span>
              </div>
              <p className="text-[11px] text-[var(--muted-foreground)]">{t('organization.dagProgress.settlementHint')}</p>
            </div>
          </div>

          <dl
            data-testid="ceo-dag-status-counts"
            className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3 lg:grid-cols-6"
          >
            {Object.entries(progress.value.counts).map(([label, count]) => (
              <div
                key={label}
                className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3 py-2"
              >
                <dt className="text-[11px] text-[var(--muted-foreground)]">{label.toUpperCase()}</dt>
                <dd className="font-mono text-sm font-semibold tabular-nums text-[var(--foreground)]">
                  {String(count)}
                </dd>
              </div>
            ))}
          </dl>

          {progress.value.nodes.length === 0 ? (
            <p className="text-xs text-[var(--muted-foreground)]">{t('organization.dagProgress.noNodes')}</p>
          ) : (
            <ol
              data-testid="ceo-dag-node-list"
              className="max-h-96 space-y-2 overflow-y-auto"
            >
              {progress.value.nodes.map((node) => (
                <li
                  key={node.nodeId}
                  className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3 py-2"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="break-words text-xs font-medium text-[var(--foreground)]">
                      {node.title}
                    </div>
                    <div className="break-all font-mono text-[11px] text-[var(--muted-foreground)]">
                      {t('organization.dagProgress.nodeRevision', { id: node.nodeId, revision: node.nodeRevision })}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-[var(--secondary)] px-2.5 py-1 font-mono text-[11px] text-[var(--foreground)]">
                    {nodeStatusLabel(node.status)}
                  </span>
                </li>
              ))}
            </ol>
          )}
          <button
            type="button"
            className="px-3 py-1.5 rounded-xl border border-[var(--card-border)] text-xs text-[var(--foreground)]"
            onClick={() => setProgressRetry((value) => value + 1)}
          >
            {t('organization.dagProgress.refreshNow')}
          </button>
        </div>
      ) : null}
    </section>
  );
}
