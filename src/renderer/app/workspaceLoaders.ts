import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { TFunction } from 'i18next';
import {
  parseActivityId,
  parseGoalId,
  type ActivityId,
  type DagRunId,
  type SnapshotId,
  type WorkspaceId,
} from '../../shared/ids';
import {
  dagRunSnapshotFilter,
  pickPreferredObservableMember,
  resolveObservableMemberAttempt,
  resolveObservableMemberSnapshotId,
} from '../api/dagRunSnapshot';
import { GatewayOfflineError, type GatewayClient } from '../api/gatewayClient';
import { syncModelCatalogSafely } from '../api/modelCatalogBootstrap';
import type {
  ConsoleItemMeta,
  ConsoleProjectItem,
  DagRun,
  DagRunEventsPage,
  ForgeDagCurrentResult,
  ForgeDagRunSettlementGetResult,
  ForgeDashboardScope,
  ForgeGoal,
  ForgeLocationEntry,
  RegisteredWorkspaceScope,
} from '../api/types';
import {
  inspectWorkspaceDagRunsBounded,
  reconcileInspectedDagRunThreads,
} from '../api/workspaceDagRunLoader';
import { applyDagRunConsoleMeta, resolveAuthoritativeProfilesForMembers, upsertDagRunInHistory } from '../components/center/dagRunAuthority';
import type { DiscussionSessionSnapshot } from '../components/center/DiscussionRoom';
import { bindWorkingDagRunMemberStreams } from '../components/center/executionRunControl';
import type { GatewayHealthTone, RailDestination } from '../components/rail/LeftIconRail';
import { reconcileWorkspaceThreadsMap } from '../components/sidebar/discussionListOrder';
import {
  filterVisibleWorkspacesByLocation,
  reconcileItemMetadataTombstones,
} from '../components/sidebar/projectUniqueness';
import type {
  AgentProfileView,
  CodeDiffFileView,
  DagRunHistoryItem,
  DagRunMemberView,
  DagRunView,
  DagStateView,
  ThreadSummary,
} from '../components/types/uiModels';
import type { StreamBufferStore } from '../stores/streamBufferStore';
import {
  isAborted,
  isRightPaneEligibleView,
  safeParseNodeId,
  safeParseSnapshotId,
  type RawWorkspaceDagRunsState,
  type WorkspaceRecord,
} from './appContracts';
import {
  mapDagResult,
  mapDagRunInspection,
  mapSettlementToDiffFiles,
} from './dagRunViewMappers';
import { formatRelativeAge } from './discussionSnapshotMappers';
import { findProjectRecord } from './projectSelection';
import {
  buildWorkspaceRecords,
  consoleProjectToWorkspaceRecord,
  loadEnabledLocationWorkspaces,
  mergeAndDeduplicateWorkspaces,
} from './workspaceRecordMappers';

interface GoalActivityEntry {
  readonly activityId: ActivityId;
  readonly goal: ForgeGoal;
}

async function collectWorkspaceForgeGoals(params: {
  readonly activeClient: GatewayClient;
  readonly dashScope: ForgeDashboardScope;
  readonly dismissedDagRunIds: ReadonlySet<string>;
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
      if (params.dismissedDagRunIds.has(goal.goalId)) continue;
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
  readonly dismissedDagRunIdsRef: RefObject<Set<string>>;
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
      dismissedDagRunIds: params.dismissedDagRunIdsRef.current,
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

export function openMemberStreamIfReadyHelper(params: {
  readonly workspaceId: WorkspaceId;
  readonly member: DagRunMemberView;
  readonly bindAsDagNode: boolean;
  readonly activeClient: GatewayClient;
  readonly streamStore: StreamBufferStore;
}): void {
  const rawSnapshotId = resolveObservableMemberSnapshotId(params.member);
  if (rawSnapshotId === null || params.member.snapshotFilter === undefined) return;
  const snapshotId = safeParseSnapshotId(rawSnapshotId);
  if (snapshotId === null) return;
  const parsedMemberNodeId = params.bindAsDagNode ? safeParseNodeId(params.member.memberId) : null;
  params.streamStore.ensureStream({
    client: params.activeClient,
    workspaceId: params.workspaceId,
    snapshotId,
    filter: params.member.snapshotFilter,
    ...(parsedMemberNodeId !== null ? { nodeId: parsedMemberNodeId } : {}),
  });
}

async function fetchPrimarySettlement(params: {
  readonly activeClient: GatewayClient;
  readonly workspace: WorkspaceRecord;
  readonly dagRunId: Parameters<GatewayClient['fetchDagRunOverview']>[1];
  readonly signal?: AbortSignal | undefined;
}): Promise<ForgeDagRunSettlementGetResult | null> {
  if (params.workspace.scope === null) return null;
  try {
    const overview = await params.activeClient.fetchDagRunOverview(
      params.workspace.workspaceId,
      params.dagRunId,
      {
        workspaceRevision: params.workspace.scope.workspace_revision,
        locationId: params.workspace.scope.locator.location_id,
        expectedRevision: params.workspace.scope.locator.expected_revision,
        relativeRoot: params.workspace.scope.locator.relative_root,
      },
      params.signal,
    );
    return overview.forgeSettlement;
  } catch {
    return null;
  }
}

function bindWorkspaceObservableStreams(params: {
  readonly activeClient: GatewayClient;
  readonly workspace: WorkspaceRecord;
  readonly primaryEntry: Awaited<ReturnType<typeof inspectWorkspaceDagRunsBounded>>[number];
  readonly mappedHistory: readonly DagRunView[];
  readonly selectedDagMemberId: string | null;
  readonly streamStore: StreamBufferStore;
  readonly setSelectedSnapshotId: Dispatch<SetStateAction<SnapshotId | null>>;
}): void {
  const activeMember = pickPreferredObservableMember(
    params.primaryEntry.insp.members,
    (member) =>
      resolveObservableMemberSnapshotId(member) !== null &&
      resolveObservableMemberAttempt(member) > 0,
    params.selectedDagMemberId,
  );
  const observableSnapshotId = resolveObservableMemberSnapshotId(activeMember);
  if (activeMember !== undefined && observableSnapshotId !== null) {
    params.setSelectedSnapshotId(observableSnapshotId);
    const parsedNodeId = safeParseNodeId(activeMember.memberId);
    params.streamStore.ensureStream({
      client: params.activeClient,
      workspaceId: params.workspace.workspaceId,
      snapshotId: observableSnapshotId,
      ...(parsedNodeId !== null ? { nodeId: parsedNodeId } : {}),
      filter: dagRunSnapshotFilter(params.primaryEntry.runItem, activeMember),
    });
  }
  bindWorkingDagRunMemberStreams(params.mappedHistory, (member) => {
    openMemberStreamIfReadyHelper({
      workspaceId: params.workspace.workspaceId,
      member,
      bindAsDagNode: true,
      activeClient: params.activeClient,
      streamStore: params.streamStore,
    });
  });
}

function mapInspectedRunsToHistory(params: {
  readonly orderedInspected: Awaited<ReturnType<typeof inspectWorkspaceDagRunsBounded>>;
  readonly effectiveProfiles: readonly AgentProfileView[];
  readonly settlementResult: ForgeDagRunSettlementGetResult | null;
  readonly metaByKey: ReadonlyMap<string, ConsoleItemMeta>;
  readonly dismissedDagRunIds: ReadonlySet<string>;
}): readonly DagRunView[] {
  return params.orderedInspected
    .map((entry, idx) => {
      const mapped = mapDagRunInspection(
        entry.insp,
        entry.eventsPage.events,
        params.effectiveProfiles,
        idx === 0 ? params.settlementResult : null,
      );
      return applyDagRunConsoleMeta(mapped, params.metaByKey.get(`dag:${mapped.dagRunId}`));
    })
    .filter((item) => !params.dismissedDagRunIds.has(item.dagRunId));
}

function applyWorkspaceDagRunAndDiffState(params: {
  readonly mappedHistory: readonly DagRunView[];
  readonly settlementResult: ForgeDagRunSettlementGetResult | null;
  readonly setDagRunHistory: Dispatch<SetStateAction<readonly DagRunView[]>>;
  readonly setDagRun: Dispatch<SetStateAction<DagRunView | null>>;
  readonly setDiffFiles: Dispatch<SetStateAction<readonly CodeDiffFileView[]>>;
}): void {
  const mappedDagRun = params.mappedHistory.at(0) ?? null;
  params.setDagRunHistory(params.mappedHistory);
  params.setDagRun((prev) => {
    if (prev !== null) {
      const matchedPrev = params.mappedHistory.find((h) => h.dagRunId === prev.dagRunId);
      if (matchedPrev !== undefined) return matchedPrev;
    }
    return mappedDagRun;
  });
  params.setDiffFiles(mapSettlementToDiffFiles(params.settlementResult));
}

export interface LoadWorkspaceDetailParams {
  readonly workspace: WorkspaceRecord;
  readonly knownProfiles: readonly AgentProfileView[];
  readonly signal?: AbortSignal | undefined;
  readonly activeClient: GatewayClient;
  readonly profilesRef: RefObject<readonly AgentProfileView[]>;
  readonly refreshProfiles: (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ) => Promise<readonly AgentProfileView[]>;
  readonly discussionSessionsRef: RefObject<readonly DiscussionSessionSnapshot[]>;
  readonly consoleItemMetaByKeyRef: RefObject<Map<string, ConsoleItemMeta>>;
  readonly dismissedThreadIdsRef: RefObject<Set<string>>;
  readonly dismissedDagRunIdsRef: RefObject<Set<string>>;
  readonly centerViewRef: RefObject<RailDestination>;
  readonly selectedDagMemberId: string | null;
  readonly streamStore: StreamBufferStore;
  readonly loadForgeDag: (
    workspace: WorkspaceRecord,
    preferredGoalId: string | null,
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ) => Promise<void>;
  readonly setDagState: Dispatch<SetStateAction<DagStateView>>;
  readonly setDagProgress: Dispatch<
    SetStateAction<Awaited<ReturnType<GatewayClient['readForgeDagProgress']>> | null>
  >;
  readonly setDagProgressError: Dispatch<SetStateAction<string | null>>;
  readonly setDagRun: Dispatch<SetStateAction<DagRunView | null>>;
  readonly setDagRunHistory: Dispatch<SetStateAction<readonly DagRunView[]>>;
  readonly setRawWorkspaceDagRuns: Dispatch<SetStateAction<RawWorkspaceDagRunsState>>;
  readonly setDiffFiles: Dispatch<SetStateAction<readonly CodeDiffFileView[]>>;
  readonly setGovernanceRevision: Dispatch<SetStateAction<number | null>>;
  readonly setThreadsByWorkspace: Dispatch<
    SetStateAction<ReadonlyMap<string, readonly ThreadSummary[]>>
  >;
  readonly setWorkspacePaneOpen: Dispatch<SetStateAction<boolean>>;
  readonly setSelectedSnapshotId: Dispatch<SetStateAction<SnapshotId | null>>;
  readonly setGatewayHealth: Dispatch<SetStateAction<GatewayHealthTone>>;
  readonly setGatewayOfflineMessage: Dispatch<SetStateAction<string | null>>;
}

function isTerminalDagRunState(run: DagRun): boolean {
  return run.state === 'ABORTED' || run.state === 'SETTLED';
}

function reconcileObservedDagRun(current: DagRun, observed: DagRun): DagRun {
  if (current.workspaceId !== observed.workspaceId || current.dagRunId !== observed.dagRunId) {
    return observed;
  }
  if (current.revision > observed.revision) return current;
  if (isTerminalDagRunState(current) && !isTerminalDagRunState(observed)) {
    return current;
  }
  if (
    current.revision === observed.revision &&
    isTerminalDagRunState(current) &&
    isTerminalDagRunState(observed) &&
    current.state !== observed.state
  ) {
    return current;
  }
  return observed;
}

export function mergeWorkspaceDagRunSnapshot(
  previous: RawWorkspaceDagRunsState,
  next: RawWorkspaceDagRunsState,
): RawWorkspaceDagRunsState {
  if (previous === next) return previous;
  if (previous.workspaceId === null || previous.workspaceId !== next.workspaceId) return next;
  const previousById = new Map(previous.runs.map((run) => [run.dagRunId, run]));
  return {
    ...next,
    runs: next.runs.map((run) => {
      const current = previousById.get(run.dagRunId);
      return current !== undefined ? reconcileObservedDagRun(current, run) : run;
    }),
  };
}

export function observeTerminalWorkspaceDagRun(
  state: RawWorkspaceDagRunsState,
  observed: DagRun,
): RawWorkspaceDagRunsState {
  if (state.workspaceId !== observed.workspaceId || !isTerminalDagRunState(observed)) return state;
  const runs = state.runs.map((current) =>
    current.dagRunId === observed.dagRunId ? reconcileObservedDagRun(current, observed) : current,
  );
  return runs.some((run, index) => run !== state.runs[index]) ? { ...state, runs } : state;
}

export async function loadWorkspaceDetailAction(
  params: LoadWorkspaceDetailParams,
): Promise<void> {
  const { workspace, signal, activeClient } = params;
  if (workspace.isLocalDraft && workspace.projectId === undefined) {
    params.setDagState({ kind: 'none' });
    params.setDagProgress(null);
    params.setDagProgressError(null);
    params.setDagRun(null);
    params.setRawWorkspaceDagRuns({ status: 'loaded', workspaceId: workspace.workspaceId, runs: [], error: null });
    params.setDiffFiles([]);
    return;
  }

  params.setRawWorkspaceDagRuns((prev) =>
    prev.workspaceId === workspace.workspaceId && prev.status === 'loaded'
      ? prev
      : { status: 'loading', workspaceId: workspace.workspaceId, runs: [], error: null },
  );

  const clearEmptyWorkspaceDagRuns = async (): Promise<void> => {
    params.setDagRun(null);
    params.setDagRunHistory([]);
    params.setDiffFiles([]);
    params.setGovernanceRevision(null);
    if (!workspace.isLocalDraft) {
      await params.loadForgeDag(workspace, null, signal, activeClient);
    }
  };

  let rawRunsLoaded = false;
  try {
    const runs = await activeClient.listDagRuns(workspace.workspaceId, 32, signal);
    if (isAborted(signal)) return;
    params.setRawWorkspaceDagRuns({ status: 'loaded', workspaceId: workspace.workspaceId, runs, error: null });
    rawRunsLoaded = true;
    if (runs.length === 0) {
      await clearEmptyWorkspaceDagRuns();
      return;
    }

    const orderedInspected = await inspectWorkspaceDagRunsBounded({
      client: activeClient,
      workspaceId: workspace.workspaceId,
      runs,
      metaByKey: params.consoleItemMetaByKeyRef.current,
      dismissedDagRunIds: params.dismissedDagRunIdsRef.current,
      dismissedThreadIds: params.dismissedThreadIdsRef.current,
      signal,
    });
    if (isAborted(signal)) return;

    const primaryEntry = orderedInspected.at(0);
    if (primaryEntry === undefined) {
      await clearEmptyWorkspaceDagRuns();
      return;
    }

    const nextWorkspaceThreads = reconcileInspectedDagRunThreads({
      workspaceId: workspace.workspaceId,
      orderedInspected,
      metaByKey: params.consoleItemMetaByKeyRef.current,
      discussionSessions: params.discussionSessionsRef.current,
      dismissedDagRunIds: params.dismissedDagRunIdsRef.current,
      dismissedThreadIds: params.dismissedThreadIdsRef.current,
      formatRelativeAge,
    });
    params.setThreadsByWorkspace((prev) =>
      reconcileWorkspaceThreadsMap(prev, workspace.workspaceId, nextWorkspaceThreads),
    );

    const settlementResult = await fetchPrimarySettlement({
      activeClient,
      workspace,
      dagRunId: primaryEntry.runItem.dagRunId,
      signal,
    });
    if (isAborted(signal)) return;

    const effectiveProfiles = await resolveAuthoritativeProfilesForMembers({
      client: activeClient,
      members: orderedInspected.flatMap((entry) => entry.insp.members),
      knownProfiles:
        params.knownProfiles.length >= params.profilesRef.current.length
          ? params.knownProfiles
          : params.profilesRef.current,
      refreshProfiles: (sig) => params.refreshProfiles(sig, activeClient),
      signal,
    });
    if (isAborted(signal)) return;

    const mappedHistory = mapInspectedRunsToHistory({
      orderedInspected,
      effectiveProfiles,
      settlementResult,
      metaByKey: params.consoleItemMetaByKeyRef.current,
      dismissedDagRunIds: params.dismissedDagRunIdsRef.current,
    });
    applyWorkspaceDagRunAndDiffState({
      mappedHistory,
      settlementResult,
      setDagRunHistory: params.setDagRunHistory,
      setDagRun: params.setDagRun,
      setDiffFiles: params.setDiffFiles,
    });

    params.setGovernanceRevision(null);
    if (!workspace.isLocalDraft) {
      await params.loadForgeDag(workspace, null, signal, activeClient);
    }
    if (isAborted(signal)) return;

    if (isRightPaneEligibleView(params.centerViewRef.current)) {
      params.setWorkspacePaneOpen(true);
    }

    bindWorkspaceObservableStreams({
      activeClient,
      workspace,
      primaryEntry,
      mappedHistory,
      selectedDagMemberId: params.selectedDagMemberId,
      streamStore: params.streamStore,
      setSelectedSnapshotId: params.setSelectedSnapshotId,
    });
  } catch (error: unknown) {
    if (!isAborted(signal)) {
      if (!rawRunsLoaded) {
        const message = error instanceof Error ? error.message : String(error);
        params.setRawWorkspaceDagRuns({ status: 'error', workspaceId: workspace.workspaceId, runs: [], error: message });
      }
      if (error instanceof GatewayOfflineError) {
        params.setGatewayHealth('offline');
        params.setGatewayOfflineMessage(error.message);
      }
    }
  }
}

/** Inspects a single raw DagRun directly (including sidebar-dismissed or older runs clicked from Home). */
export async function inspectRawDagRunAction(params: {
  readonly workspace: WorkspaceRecord;
  readonly runId: DagRunId;
  readonly setDagRunHistory: Dispatch<SetStateAction<readonly DagRunView[]>>;
  readonly activeClient: GatewayClient;
  readonly knownProfiles: readonly AgentProfileView[];
  readonly profilesRef: RefObject<readonly AgentProfileView[]>;
  readonly refreshProfiles: (signal?: AbortSignal, overrideClient?: GatewayClient) => Promise<readonly AgentProfileView[]>;
  readonly consoleItemMetaByKeyRef: RefObject<Map<string, ConsoleItemMeta>>;
  readonly selectedDagMemberId: string | null;
  readonly streamStore: StreamBufferStore;
  readonly setDagRun: Dispatch<SetStateAction<DagRunView | null>>;
  readonly setDiffFiles: Dispatch<SetStateAction<readonly CodeDiffFileView[]>>;
  readonly setSelectedSnapshotId: Dispatch<SetStateAction<SnapshotId | null>>;
  readonly signal?: AbortSignal | undefined;
}): Promise<boolean> {
  const { workspace, runId, activeClient, signal } = params;
  try {
    const emptyEvents: DagRunEventsPage = { events: [], nextAfterSeq: null, hasMore: false };
    const [insp, eventsPage] = await Promise.all([
      activeClient.inspectDagRun(workspace.workspaceId, runId, signal),
      activeClient.listDagRunEvents(workspace.workspaceId, runId, { limit: 128 }, signal).catch(() => emptyEvents),
    ]);
    if (isAborted(signal)) return false;
    const settlement = await fetchPrimarySettlement({ activeClient, workspace, dagRunId: runId, signal });
    if (isAborted(signal)) return false;
    const effectiveProfiles = await resolveAuthoritativeProfilesForMembers({
      client: activeClient,
      members: insp.members,
      knownProfiles: params.knownProfiles.length >= params.profilesRef.current.length ? params.knownProfiles : params.profilesRef.current,
      refreshProfiles: (sig) => params.refreshProfiles(sig, activeClient),
      signal,
    });
    if (isAborted(signal)) return false;
    const baseView = mapDagRunInspection(insp, eventsPage.events, effectiveProfiles, settlement);
    const mapped = applyDagRunConsoleMeta(baseView, params.consoleItemMetaByKeyRef.current.get(`dag:${runId}`));
    params.setDagRunHistory((prev) => upsertDagRunInHistory(prev, mapped, true));
    params.setDagRun(mapped);
    params.setDiffFiles(mapSettlementToDiffFiles(settlement));
    bindWorkspaceObservableStreams({
      activeClient,
      workspace,
      primaryEntry: { runItem: insp.run, insp, eventsPage },
      mappedHistory: [mapped],
      selectedDagMemberId: params.selectedDagMemberId,
      streamStore: params.streamStore,
      setSelectedSnapshotId: params.setSelectedSnapshotId,
    });
    return true;
  } catch {
    return false;
  }
}

async function fetchBootstrapInventory(params: {
  readonly activeClient: GatewayClient;
  readonly signal?: AbortSignal | undefined;
  readonly refreshProfiles: (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ) => Promise<readonly AgentProfileView[]>;
  readonly refreshDiscussionSessions: (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ) => Promise<void>;
}) {
  const { activeClient, signal } = params;
  return Promise.all([
    activeClient.listForgeLocations(signal).catch((): readonly ForgeLocationEntry[] => []),
    activeClient.listWorkspaceScopes(signal).catch((): readonly RegisteredWorkspaceScope[] => []),
    params.refreshProfiles(signal, activeClient),
    // Null means the project list could not be read: the switcher says so instead of showing none.
    activeClient
      .fetchConsoleProjects(signal)
      .then((response) => response.projects)
      .catch((): readonly ConsoleProjectItem[] | null => null),
    typeof activeClient.fetchConsoleItemMetadata === 'function'
      ? activeClient
          .fetchConsoleItemMetadata(signal)
          .then((response) => response.items)
          .catch((): readonly ConsoleItemMeta[] => [])
      : Promise.resolve<readonly ConsoleItemMeta[]>([]),
    params.refreshDiscussionSessions(signal, activeClient),
  ]);
}

function scheduleUnscopedPersistedProvisioning(params: {
  readonly merged: readonly WorkspaceRecord[];
  readonly persistedProjectIdSet: ReadonlySet<string>;
  readonly targetWorkspace: WorkspaceRecord;
  readonly loadedProfiles: readonly AgentProfileView[];
  readonly activeClient: GatewayClient;
  readonly signal?: AbortSignal | undefined;
  readonly ensureWorkspaceScopeReady: (
    target: WorkspaceRecord | null,
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
    options?: {
      readonly assumeOnline?: boolean | undefined;
      readonly swallowErrors?: boolean | undefined;
    },
  ) => Promise<WorkspaceRecord | null>;
  readonly refreshSkills: (
    targetWorkspaceId: WorkspaceId | null,
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ) => Promise<void>;
  readonly loadWorkspaceDetail: (
    workspace: WorkspaceRecord,
    knownProfiles: readonly AgentProfileView[],
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ) => Promise<void>;
}): void {
  const unscopedPersisted = params.merged.filter(
    (w) =>
      params.persistedProjectIdSet.has(w.workspaceId) &&
      (w.scope === null || w.registeredScope?.active !== true),
  );
  if (
    unscopedPersisted.length === 0 ||
    typeof params.activeClient.ensureConsoleProjectScope !== 'function'
  ) {
    return;
  }
  void Promise.allSettled(
    unscopedPersisted.map(async (projectWorkspace) => {
      const selected = projectWorkspace.workspaceId === params.targetWorkspace.workspaceId;
      const upgraded = await params.ensureWorkspaceScopeReady(
        selected ? params.targetWorkspace : projectWorkspace,
        params.signal,
        params.activeClient,
        { assumeOnline: true, swallowErrors: true },
      );
      if (
        upgraded !== null &&
        !upgraded.isLocalDraft &&
        selected &&
        !isAborted(params.signal)
      ) {
        await Promise.all([
          params.refreshSkills(upgraded.workspaceId, params.signal, params.activeClient),
          params.loadWorkspaceDetail(
            upgraded,
            params.loadedProfiles,
            params.signal,
            params.activeClient,
          ),
        ]);
      }
    }),
  );
}

export async function bootstrapGatewayAction(params: {
  readonly signal?: AbortSignal | undefined;
  readonly activeClient: GatewayClient;
  /** Records the gateway project list (null: failed) and returns the still-selected project. */
  readonly applyProjectList: (projects: readonly ConsoleProjectItem[] | null) => ConsoleProjectItem | null;
  readonly localDrafts: readonly WorkspaceRecord[];
  readonly hiddenWorkspaceIdsRef: RefObject<Set<string>>;
  readonly consoleItemMetaByKeyRef: RefObject<Map<string, ConsoleItemMeta>>;
  readonly dismissedThreadIdsRef: RefObject<Set<string>>;
  readonly dismissedDagRunIdsRef: RefObject<Set<string>>;
  readonly setIsRetryingGateway: Dispatch<SetStateAction<boolean>>;
  readonly setGatewayHealth: Dispatch<SetStateAction<GatewayHealthTone>>;
  readonly setGatewayOfflineMessage: Dispatch<SetStateAction<string | null>>;
  readonly setDiscussionSessions: Dispatch<SetStateAction<readonly DiscussionSessionSnapshot[]>>;
  readonly setLocalDrafts: Dispatch<SetStateAction<readonly WorkspaceRecord[]>>;
  readonly setWorkspaces: Dispatch<SetStateAction<readonly WorkspaceRecord[]>>;
  readonly setActiveWorkspaceId: Dispatch<SetStateAction<WorkspaceId | null>>;
  readonly refreshDaemonLogs: (signal?: AbortSignal, overrideClient?: GatewayClient) => Promise<void>;
  readonly refreshConsoleHub: (signal?: AbortSignal, overrideClient?: GatewayClient) => Promise<void>;
  readonly refreshDiscussionPersonas: (signal?: AbortSignal, overrideClient?: GatewayClient) => Promise<void>;
  readonly refreshCliSettings: (signal?: AbortSignal, overrideClient?: GatewayClient) => Promise<void>;
  readonly refreshQuotaUsage: () => void;
  readonly refreshProfiles: (
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ) => Promise<readonly AgentProfileView[]>;
  readonly refreshDiscussionSessions: (signal?: AbortSignal, overrideClient?: GatewayClient) => Promise<void>;
  readonly refreshSkills: (
    targetWorkspaceId: WorkspaceId | null,
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ) => Promise<void>;
  readonly loadWorkspaceDetail: (
    workspace: WorkspaceRecord,
    knownProfiles: readonly AgentProfileView[],
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
  ) => Promise<void>;
  readonly ensureWorkspaceScopeReady: (
    target: WorkspaceRecord | null,
    signal?: AbortSignal,
    overrideClient?: GatewayClient,
    options?: {
      readonly assumeOnline?: boolean | undefined;
      readonly swallowErrors?: boolean | undefined;
    },
  ) => Promise<WorkspaceRecord | null>;
  readonly t: TFunction;
}): Promise<void> {
  const { signal, activeClient } = params;
  params.setIsRetryingGateway(true);
  params.setGatewayHealth('checking');
  try {
    await activeClient.healthz(signal);
    if (isAborted(signal)) return;
    params.setGatewayHealth('online');
    params.setGatewayOfflineMessage(null);
    void syncModelCatalogSafely(activeClient, signal);
    void params.refreshDaemonLogs(signal, activeClient);
    void params.refreshConsoleHub(signal, activeClient);
    void params.refreshDiscussionPersonas(signal, activeClient);
    void params.refreshCliSettings(signal, activeClient);
    params.refreshQuotaUsage();

    const [locations, scopes, loadedProfiles, consoleProjects, itemMetadataItems] =
      await fetchBootstrapInventory({
        activeClient,
        signal,
        refreshProfiles: params.refreshProfiles,
        refreshDiscussionSessions: params.refreshDiscussionSessions,
      });
    if (isAborted(signal)) return;

    const persistedProjects = (consoleProjects ?? []).map(consoleProjectToWorkspaceRecord);
    const persistedProjectIdSet = new Set(persistedProjects.map((p) => p.workspaceId));
    const nextHiddenWorkspaces = new Set<string>(params.hiddenWorkspaceIdsRef.current);
    const nextMetaByKey = new Map<string, ConsoleItemMeta>();
    reconcileItemMetadataTombstones(itemMetadataItems, persistedProjectIdSet, {
      hiddenWorkspaces: nextHiddenWorkspaces,
      metaByKey: nextMetaByKey,
      dismissedThreadIds: params.dismissedThreadIdsRef.current,
      dismissedDagRunIds: params.dismissedDagRunIdsRef.current,
    });
    params.hiddenWorkspaceIdsRef.current = nextHiddenWorkspaces;
    params.consoleItemMetaByKeyRef.current = nextMetaByKey;

    if (params.dismissedThreadIdsRef.current.size > 0) {
      params.setDiscussionSessions((prev) =>
        prev.filter((s) => !params.dismissedThreadIdsRef.current.has(s.sessionId)),
      );
    }

    const mergedLocalProjects = mergeAndDeduplicateWorkspaces([
      ...persistedProjects,
      ...params.localDrafts,
    ]).filter((w) => !params.hiddenWorkspaceIdsRef.current.has(w.workspaceId));
    if (persistedProjects.length > 0 || params.hiddenWorkspaceIdsRef.current.size > 0) {
      params.setLocalDrafts(mergedLocalProjects);
    }

    const workspacesByLocation = await loadEnabledLocationWorkspaces(activeClient, locations, signal);
    if (isAborted(signal)) return;

    const hiddenSet = params.hiddenWorkspaceIdsRef.current;
    const merged = buildWorkspaceRecords(
      locations,
      filterVisibleWorkspacesByLocation(workspacesByLocation, hiddenSet),
      scopes.filter((s) => !hiddenSet.has(s.workspaceId)),
      mergedLocalProjects,
    ).filter((w) => !hiddenSet.has(w.workspaceId));
    params.setWorkspaces(merged);

    const selectedProject = params.applyProjectList(consoleProjects);
    const targetWorkspace = selectedProject === null ? null : findProjectRecord(merged, selectedProject);
    params.setActiveWorkspaceId(targetWorkspace?.workspaceId ?? null);

    if (targetWorkspace !== null) {
      await Promise.all([
        params.refreshSkills(targetWorkspace.workspaceId, signal, activeClient),
        params.loadWorkspaceDetail(targetWorkspace, loadedProfiles, signal, activeClient),
      ]);
      scheduleUnscopedPersistedProvisioning({
        merged,
        persistedProjectIdSet,
        targetWorkspace,
        loadedProfiles,
        activeClient,
        signal,
        ensureWorkspaceScopeReady: params.ensureWorkspaceScopeReady,
        refreshSkills: params.refreshSkills,
        loadWorkspaceDetail: params.loadWorkspaceDetail,
      });
    } else {
      await params.refreshSkills(null, signal, activeClient);
    }
  } catch (error: unknown) {
    if (!isAborted(signal)) {
      params.applyProjectList(null);
      params.setGatewayHealth('offline');
      params.setGatewayOfflineMessage(
        error instanceof Error ? error.message : params.t('errors.gatewayUnreachable'),
      );
    }
  } finally {
    if (!isAborted(signal)) params.setIsRetryingGateway(false);
  }
}
