import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { DagRunId, SnapshotId, WorkspaceId } from '../../shared/ids';
import {
  dagRunSnapshotFilter,
  pickPreferredObservableMember,
  resolveObservableMemberAttempt,
  resolveObservableMemberSnapshotId,
} from '../api/dagRunSnapshot';
import { GatewayOfflineError, type GatewayClient } from '../api/gatewayClient';
import type {
  ConsoleItemMeta,
  DagRun,
  DagRunEventsPage,
  ForgeDagRunSettlementGetResult,
} from '../api/types';
import {
  inspectWorkspaceDagRunsBounded,
  reconcileInspectedDagRunThreads,
} from '../api/workspaceDagRunLoader';
import {
  applyDagRunConsoleMeta,
  resolveAuthoritativeProfilesForMembers,
  upsertDagRunInHistory,
} from '../components/center/dagRunAuthority';
import type { DiscussionSessionSnapshot } from '../components/center/DiscussionRoom';
import { bindWorkingDagRunMemberStreams } from '../components/center/executionRunControl';
import type { GatewayHealthTone, RailDestination } from '../components/rail/LeftIconRail';
import { reconcileWorkspaceThreadsMap } from '../components/sidebar/discussionListOrder';
import type {
  AgentProfileView,
  CodeDiffFileView,
  DagRunMemberView,
  DagRunView,
  DagStateView,
  ThreadSummary,
} from '../components/types/uiModels';
import type { StreamBufferStore } from '../stores/streamBufferStore';
import {
  isAborted,
  isRightPaneEligibleView,
  type RawWorkspaceDagRunsState,
  type WorkspaceRecord,
} from './appContracts';
import { mapDagRunInspection, mapSettlementToDiffFiles } from './dagRunViewMappers';
import { formatRelativeAge } from './discussionSnapshotMappers';
import { describeError } from '../api/gatewayErrors';
import { tryParseNodeId, tryParseSnapshotId } from '../api/snapshotOutputHelpers';

export function openMemberStreamIfReadyHelper(params: {
  readonly workspaceId: WorkspaceId;
  readonly member: DagRunMemberView;
  readonly bindAsDagNode: boolean;
  readonly activeClient: GatewayClient;
  readonly streamStore: StreamBufferStore;
}): void {
  const rawSnapshotId = resolveObservableMemberSnapshotId(params.member);
  if (rawSnapshotId === null || params.member.snapshotFilter === undefined) return;
  const snapshotId = tryParseSnapshotId(rawSnapshotId);
  if (snapshotId === null) return;
  const parsedMemberNodeId = params.bindAsDagNode ? tryParseNodeId(params.member.memberId) : null;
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
    const parsedNodeId = tryParseNodeId(activeMember.memberId);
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
}): readonly DagRunView[] {
  return params.orderedInspected.map((entry, idx) => {
    const mapped = mapDagRunInspection(
      entry.insp,
      entry.eventsPage.events,
      params.effectiveProfiles,
      idx === 0 ? params.settlementResult : null,
    );
    return applyDagRunConsoleMeta(mapped, params.metaByKey.get(`dag:${mapped.dagRunId}`));
  });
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
        const message = describeError(error);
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
