import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { TFunction } from 'i18next';
import {
  parseActivityId,
  parseGoalId,
  type ActivityId,
} from '../../shared/ids';
import type { GatewayClient } from '../api/gatewayClient';
import type {
  ForgeDagCurrentResult,
  ForgeDashboardScope,
  ForgeGoal,
} from '../api/types';
import type { DagRunHistoryItem, DagStateView } from '../components/types/uiModels';
import { isAborted, type WorkspaceRecord } from './appContracts';
import { mapDagResult } from './dagRunViewMappers';
import { formatRelativeAge } from './discussionSnapshotMappers';

interface GoalActivityEntry {
  readonly activityId: ActivityId;
  readonly goal: ForgeGoal;
}

async function collectWorkspaceForgeGoals(params: {
  readonly activeClient: GatewayClient;
  readonly dashScope: ForgeDashboardScope;
  readonly signal?: AbortSignal | undefined;
}): Promise<{
  readonly goalEntries: GoalActivityEntry[];
  readonly goalActivityMap: Map<string, ActivityId>;
} | null> {
  const activityResult = await params.activeClient.listForgeActivities(
    {
      locator: params.dashScope.locator,
      workspace_id: params.dashScope.workspaceId,
      workspace_revision: params.dashScope.workspaceRevision,
      limit: 50,
    },
    params.signal,
  );
  if (isAborted(params.signal)) return null;

  const goalBatches = await Promise.allSettled(
    activityResult.activities.slice(0, 12).map(async (activity) => {
      const activityId = parseActivityId(activity.activity_id);
      const response = await params.activeClient.listForgeGoals(
        { scope: params.dashScope, sessionId: null, activityId, limit: 50 },
        params.signal,
      );
      return { activityId, goals: response.goals };
    }),
  );
  if (isAborted(params.signal)) return null;

  const goalEntries: GoalActivityEntry[] = [];
  const goalActivityMap = new Map<string, ActivityId>();
  for (const batch of goalBatches) {
    if (batch.status !== 'fulfilled') continue;
    for (const goal of batch.value.goals) {
      goalActivityMap.set(goal.goalId, batch.value.activityId);
      goalEntries.push({ activityId: batch.value.activityId, goal });
    }
  }
  goalEntries.sort((a, b) => b.goal.updatedAtMs - a.goal.updatedAtMs);
  return { goalEntries, goalActivityMap };
}

function prioritizeGoalEntries(
  goalEntries: readonly GoalActivityEntry[],
  candidateGoalId: string | null,
): readonly GoalActivityEntry[] {
  if (candidateGoalId === null) return goalEntries;
  return [
    ...goalEntries.filter((entry) => entry.goal.goalId === candidateGoalId),
    ...goalEntries.filter((entry) => entry.goal.goalId !== candidateGoalId),
  ];
}

async function findFirstCurrentForgeDag(params: {
  readonly activeClient: GatewayClient;
  readonly workspace: WorkspaceRecord;
  readonly entries: readonly GoalActivityEntry[];
  readonly signal?: AbortSignal | undefined;
}): Promise<{ readonly entry: GoalActivityEntry; readonly dagResult: ForgeDagCurrentResult } | null | 'aborted'> {
  if (params.workspace.scope === null) return null;
  for (const entry of params.entries.slice(0, 8)) {
    const currentDag = await params.activeClient
      .readCurrentDag(params.workspace.scope, parseGoalId(entry.goal.goalId), params.signal)
      .catch(() => null);
    if (isAborted(params.signal)) return 'aborted';
    if (currentDag !== null && currentDag.found) {
      return { entry, dagResult: currentDag };
    }
  }
  return null;
}

function buildForgeDagHistoryEntry(params: {
  readonly goalId: ReturnType<typeof parseGoalId>;
  readonly entry: GoalActivityEntry;
  readonly mappedDag: Extract<DagStateView, { readonly kind: 'found' }>;
  readonly progress: Awaited<ReturnType<GatewayClient['readForgeDagProgress']>>;
}): DagRunHistoryItem {
  const derivedState: DagRunHistoryItem['state'] =
    params.progress.sourceState === 'current' && params.progress.canonical.status === 'settled'
      ? 'COMPLETED'
      : params.entry.goal.status.kind === 'cancelled'
        ? 'ABORTED'
        : 'ACTIVE';
  return {
    dagRunId: `dag-${params.goalId}`,
    goalId: params.goalId,
    title: params.entry.goal.objective || `Goal DAG #${String(params.mappedDag.dagRevision)}`,
    dagRevision: params.mappedDag.dagRevision,
    state: derivedState,
    updatedAtLabel: formatRelativeAge(params.entry.goal.updatedAtMs),
    timestampMs: params.entry.goal.createdAtMs,
    ...(derivedState === 'COMPLETED' ? { endedAtMs: params.entry.goal.updatedAtMs } : {}),
    nodes: params.mappedDag.nodes,
    edges: params.mappedDag.edges,
    lineage: params.mappedDag.lineage,
  };
}

export async function loadForgeDagForWorkspaceAction(params: {
  readonly workspace: WorkspaceRecord;
  readonly preferredGoalId: string | null;
  readonly signal?: AbortSignal | undefined;
  readonly activeClient: GatewayClient;
  readonly dagState: DagStateView;
  readonly activeDagRunId: string | null;
  readonly dagGoalActivityMapRef: RefObject<Map<string, ActivityId>>;
  readonly setDagState: Dispatch<SetStateAction<DagStateView>>;
  readonly setDagProgress: Dispatch<
    SetStateAction<Awaited<ReturnType<GatewayClient['readForgeDagProgress']>> | null>
  >;
  readonly setDagProgressLoading: Dispatch<SetStateAction<boolean>>;
  readonly setDagProgressError: Dispatch<SetStateAction<string | null>>;
  readonly setDagHistory: Dispatch<SetStateAction<readonly DagRunHistoryItem[]>>;
  readonly setActiveDagRunId: Dispatch<SetStateAction<string | null>>;
  readonly t: TFunction;
}): Promise<void> {
  const { workspace, preferredGoalId, signal, activeClient } = params;
  if (workspace.isLocalDraft || workspace.scope === null || workspace.registeredScope === null) {
    params.setDagProgress(null);
    params.setDagProgressError(null);
    params.setDagProgressLoading(false);
    return;
  }

  const dashScope: ForgeDashboardScope = {
    workspaceId: workspace.registeredScope.workspaceId,
    locationId: workspace.registeredScope.locationId,
    locationRevision: workspace.registeredScope.locationRevision,
    workspaceRevision: workspace.registeredScope.workspaceRevision,
    locator: workspace.registeredScope.locator,
  };

  params.setDagProgressLoading(true);
  params.setDagProgressError(null);
  try {
    const collected = await collectWorkspaceForgeGoals({
      activeClient,
      dashScope,
      signal,
    });
    if (collected === null) return;
    params.dagGoalActivityMapRef.current = collected.goalActivityMap;

    const fallbackDagGoal =
      params.activeDagRunId !== null &&
      params.activeDagRunId.startsWith('dag-') &&
      !params.activeDagRunId.startsWith('dag-run-')
        ? params.activeDagRunId.slice(4)
        : params.activeDagRunId;
    const candidateGoalId =
      preferredGoalId ??
      (params.dagState.kind === 'found' ? params.dagState.goalId : null) ??
      fallbackDagGoal;

    const chosen = await findFirstCurrentForgeDag({
      activeClient,
      workspace,
      entries: prioritizeGoalEntries(collected.goalEntries, candidateGoalId),
      signal,
    });
    if (chosen === 'aborted') return;
    if (chosen === null) {
      if (preferredGoalId === null) {
        params.setDagState({ kind: 'none' });
        params.setDagProgress(null);
      }
      return;
    }

    const goalId = parseGoalId(chosen.entry.goal.goalId);
    const mappedDag = mapDagResult(goalId, chosen.dagResult);
    params.setDagState(mappedDag);

    const progress = await activeClient.readForgeDagProgress(
      { scope: dashScope, sessionId: null, activityId: chosen.entry.activityId, goalId },
      signal,
    );
    if (isAborted(signal)) return;
    params.setDagProgress(progress);
    params.setDagProgressError(null);

    if (mappedDag.kind === 'found') {
      const historyItem = buildForgeDagHistoryEntry({
        goalId,
        entry: chosen.entry,
        mappedDag,
        progress,
      });
      params.setDagHistory((prev) => [
        historyItem,
        ...prev.filter((item) => item.goalId !== goalId && item.dagRunId !== historyItem.dagRunId),
      ]);
      params.setActiveDagRunId((curr) =>
        curr === null || preferredGoalId !== null ? historyItem.dagRunId : curr,
      );
    }
  } catch (error: unknown) {
    if (!isAborted(signal)) {
      params.setDagProgressError(error instanceof Error ? error.message : params.t('errors.loadForgeDag'));
    }
  } finally {
    if (!isAborted(signal)) params.setDagProgressLoading(false);
  }
}
