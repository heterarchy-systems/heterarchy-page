import { useEffect, useState, useSyncExternalStore, type ReactElement } from 'react';
import { parseActivityId, parseGoalId, parseWorkspaceId } from '../../../shared/ids';
import type { GatewayClient } from '../../api/gatewayClient';
import type {
  ForgeActivityProjection,
  ForgeDashboardScope,
  ForgeDagProgressResponse,
  ForgeGoal,
  RegisteredWorkspaceScope,
} from '../../api/types';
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
  return error instanceof Error ? error.message : '요청을 처리하지 못했습니다.';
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
            message: '워크스페이스 소스 범위가 여러 개라 진행 상태를 조회할 수 없습니다.',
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
      aria-label="Forge DAG 진행 상태"
      data-testid="ceo-dag-progress-panel"
      className={`${TW_CARD} min-w-0 p-5 space-y-4`}
    >
      <header className="space-y-1">
        <h4 className="text-sm font-semibold text-[var(--foreground)]">실제 DAG 진행 상태</h4>
        <p className="text-xs text-[var(--muted-foreground)]">
          Forge Activity와 Goal을 선택해 Orchestration 원본 노드 상태 및 정산 상태를 확인합니다.
        </p>
      </header>

      {activitySource.kind === 'loading' ? (
        <p role="status" className="text-xs text-[var(--muted-foreground)]">
          워크스페이스 Activity를 불러오는 중입니다.
        </p>
      ) : null}
      {activitySource.kind === 'scope_missing' ? (
        <p className="text-xs text-[var(--muted-foreground)]">
          {workspaceId === null
            ? '워크스페이스를 선택하면 원본 DAG 상태를 조회합니다.'
            : '등록된 Forge 워크스페이스 범위가 없어 DAG 상태를 조회할 수 없습니다.'}
        </p>
      ) : null}
      {activitySource.kind === 'error' ? (
        <div role="alert" className="space-y-2 text-xs text-[var(--error)]">
          <p>{`Activity 목록을 불러오지 못했습니다: ${activitySource.message}`}</p>
          <button
            type="button"
            className="px-3 py-1.5 rounded-xl border border-[var(--card-border)] text-[var(--foreground)]"
            onClick={() => {
              setGoalSource({ kind: 'idle' });
              setProgress({ kind: 'idle' });
              setActivityRetry((value) => value + 1);
            }}
          >
            Activity 다시 불러오기
          </button>
        </div>
      ) : null}

      {activitySource.kind === 'ready' ? (
        <div className="space-y-3">
          {activities.length === 0 ? (
            <p className="text-xs text-[var(--muted-foreground)]">
              이 워크스페이스에 등록된 Forge Activity가 없습니다.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <label className="min-w-0 space-y-1">
                <span className="block text-xs font-medium text-[var(--foreground)]">Forge Activity</span>
              <select
                  aria-label="Forge Activity 선택"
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
                  {activities.length !== 1 ? <option value="">Activity를 선택하세요</option> : null}
                  {activities.map((activity) => (
                    <option key={activity.activity_id} value={activity.activity_id}>
                      {`${activity.activity_id} · ${activity.state} / ${activity.liveness}`}
                    </option>
                  ))}
                </select>
              </label>

              <label className="min-w-0 space-y-1">
                <span className="block text-xs font-medium text-[var(--foreground)]">Forge Goal</span>
                <select
                  aria-label="Forge Goal 선택"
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
                  {goals.length !== 1 ? <option value="">Goal을 선택하세요</option> : null}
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
            <p role="status" className="text-xs text-[var(--muted-foreground)]">
              선택한 Activity의 Goal 목록을 불러오는 중입니다.
            </p>
          ) : null}
          {goalSource.kind === 'idle' && selectedActivityId === null && activities.length > 1 ? (
            <p className="text-xs text-[var(--muted-foreground)]">
              Activity가 여러 개입니다. 조회할 항목을 선택하세요.
            </p>
          ) : null}
          {goalSource.kind === 'empty' ? (
            <p className="text-xs text-[var(--muted-foreground)]">
              선택한 Activity에 등록된 Goal이 없습니다.
            </p>
          ) : null}
          {goalSource.kind === 'error' ? (
            <div role="alert" className="space-y-2 text-xs text-[var(--error)]">
              <p>{`Goal 목록을 불러오지 못했습니다: ${goalSource.message}`}</p>
              <button
                type="button"
                className="px-3 py-1.5 rounded-xl border border-[var(--card-border)] text-[var(--foreground)]"
                onClick={() => {
                  setGoalSource({ kind: 'idle' });
                  setProgress({ kind: 'idle' });
                  setGoalRetry((value) => value + 1);
                }}
              >
                Goal 다시 불러오기
              </button>
            </div>
          ) : null}
          {goalSource.kind === 'ready' && selectedGoalId === null && goals.length > 1 ? (
            <p className="text-xs text-[var(--muted-foreground)]">
              Goal이 여러 개입니다. 진행 상태를 확인할 Goal을 선택하세요.
            </p>
          ) : null}
          {goalSource.kind === 'ready' && goals.length === 1 ? (
            <p className="break-words text-xs text-[var(--muted-foreground)]">
              {`선택된 유일한 Goal: ${goals[0]?.objective ?? ''}`}
            </p>
          ) : null}
        </div>
      ) : null}

      {progress.kind === 'loading' ? (
        <p role="status" className="text-xs text-[var(--muted-foreground)]">
          선택한 Goal의 DAG 원본 상태를 불러오는 중입니다.
        </p>
      ) : null}
      {progress.kind === 'idle' && selectedGoalId === null && goalSource.kind === 'ready' ? (
        <p className="text-xs text-[var(--muted-foreground)]">
          선택한 Goal이 없어서 DAG 진행 상태를 조회하지 않았습니다.
        </p>
      ) : null}
      {progress.kind === 'error' ? (
        <div role="alert" className="space-y-2 text-xs text-[var(--error)]">
          <p>{`DAG 진행 상태를 불러오지 못했습니다: ${progress.message}`}</p>
          <button
            type="button"
            className="px-3 py-1.5 rounded-xl border border-[var(--card-border)] text-[var(--foreground)]"
            onClick={() => setProgressRetry((value) => value + 1)}
          >
            DAG 상태 다시 불러오기
          </button>
        </div>
      ) : null}

      {progress.kind === 'ready' ? (
        <div data-testid="ceo-dag-progress-result" aria-live="polite" className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--foreground)]">Source observation</span>
                <span
                  data-testid="ceo-dag-source-state"
                  className="rounded-full bg-[var(--secondary)] px-2.5 py-1 font-mono text-[11px] text-[var(--foreground)]"
                >
                  {sourceStateLabel(progress.value.sourceState)}
                </span>
              </div>
              <dl className="space-y-1 text-[11px] text-[var(--muted-foreground)]">
                <div className="flex flex-wrap justify-between gap-1">
                  <dt>Goal revision</dt>
                  <dd>{progress.value.goalRevision === null ? 'Unknown' : String(progress.value.goalRevision)}</dd>
                </div>
                <div className="flex flex-wrap justify-between gap-1">
                  <dt>DAG revision</dt>
                  <dd>{progress.value.dagRevision === null ? 'Unknown' : String(progress.value.dagRevision)}</dd>
                </div>
                <div className="space-y-0.5">
                  <dt>Revision identity</dt>
                  <dd className="break-all font-mono">{progress.value.revisionId ?? 'Unknown'}</dd>
                </div>
              </dl>
            </div>

            <div className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--foreground)]">Canonical settlement</span>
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
              <p className="text-[11px] text-[var(--muted-foreground)]">
                정산 상태는 노드 프로세스 종료 상태와 분리된 정본 값입니다.
              </p>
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
            <p className="text-xs text-[var(--muted-foreground)]">
              선택한 Goal에 관측된 DAG node가 없습니다.
            </p>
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
                      {`${node.nodeId} · revision ${String(node.nodeRevision)}`}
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
            지금 새로고침
          </button>
        </div>
      ) : null}
    </section>
  );
}
