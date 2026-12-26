import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { TFunction } from 'i18next';
import {
  createRequestId,
  parseDagRunEventId,
  parseDagRunId,
  type SnapshotId,
} from '../../shared/ids';
import { resolveRunApprovalMode } from '../api/approvalModeStorage';
import { carryForwardLaunchAcceptance } from '../api/dagRunAcceptanceCriteria';
import type { GatewayClient } from '../api/gatewayClient';
import { executeStudioDagResume } from '../api/resumeComposerDag';
import type { ComposerAgentSlotSpec } from '../api/runComposerDag';
import type { ConsoleItemMeta } from '../api/types';
import { mergeDagSlotSubagentPreferences } from '../components/center/dagNodeSubagentSlots';
import {
  applyDagRunConsoleMeta,
  buildDagRetryLaunchPlan,
  loadAuthoritativeDagRetryContext,
  upsertDagRunInHistory,
} from '../components/center/dagRunAuthority';
import type { DiscussionSessionSnapshot } from '../components/center/DiscussionRoom';
import { executeDagRunPause } from '../components/center/executionRunControl';
import type { DraftThreadTurn } from '../components/center/scheduledNavigation';
import {
  buildInMemoryNodeRerunContext,
  buildNodeRerunSubmissionFields,
  fetchAndBuildNodeRerunContextForRetry,
} from '../components/center/snapshotRestoreHelpers';
import type { ThreadSubmissionRegistry } from '../components/center/threadSubmissionRegistry';
import type { ProjectedWaveDagResult } from '../components/center/waveDagProjection';
import type { GatewayHealthTone } from '../components/rail/LeftIconRail';
import type {
  ActiveThreadView,
  AgentProfileView,
  ApprovalMode,
  DagRunView,
  DagStateView,
  ThreadSummary,
} from '../components/types/uiModels';
import type { ExecutionModelMode } from '../config/executionModelMode';
import type { RealtimeSyncStore } from '../stores/realtimeSyncStore';
import type { StreamBufferStore, StreamStoreSnapshot } from '../stores/streamBufferStore';
import {
  safeParseDagRunId,
  type ChatTurnSubmission,
  type ChatTurnSubmissionOverrides,
  type ComposerSelectionState,
  type WorkspaceRecord,
} from './appContracts';
import { mapDagRunInspection } from './dagRunViewMappers';
import { resolveWorkspaceHostPath } from './workspaceRecordMappers';

export interface RetryStageDeps {
  readonly waveIndex: number;
  readonly targetNodeId?: string | undefined;
  readonly activeLinkedDagRunId: string | null;
  readonly effectiveActiveDagRunId: string | null;
  readonly activeDagGoalId: string | null;
  readonly activeDagPauseKey: string | null;
  readonly effectiveDagState: DagStateView;
  readonly projectedWaveDag: ProjectedWaveDagResult | null;
  readonly streamSnapshot: StreamStoreSnapshot;
  readonly activeDraftTurn: DraftThreadTurn | null;
  readonly resolvedActiveThread: ActiveThreadView | null;
  readonly activeThreadSummary: ThreadSummary | null;
  readonly headerTitle: string;
  readonly dagAgentCount: number;
  readonly dagModelMode: ExecutionModelMode;
  readonly dagExcludedModelIds: readonly string[];
  readonly dagAgentSlots: readonly ComposerAgentSlotSpec[];
  readonly composerSelection: ComposerSelectionState;
  readonly approvalMode: ApprovalMode;
  readonly activeWorkspace: WorkspaceRecord | null;
  readonly workspaces: readonly WorkspaceRecord[];
  readonly dagRun: DagRunView | null;
  readonly dagRunHistory: readonly DagRunView[];
  readonly discussionSessions: readonly DiscussionSessionSnapshot[];
  readonly gatewayHealth: GatewayHealthTone;
  readonly client: GatewayClient;
  readonly streamStore: StreamBufferStore;
  readonly submissionRegistry: ThreadSubmissionRegistry;
  readonly profilesRef: RefObject<readonly AgentProfileView[]>;
  readonly consoleItemMetaByKeyRef: RefObject<Map<string, ConsoleItemMeta>>;
  readonly refreshProfiles: () => Promise<readonly AgentProfileView[]>;
  readonly setGateError: Dispatch<SetStateAction<string | null>>;
  readonly setPausedRunIds: Dispatch<SetStateAction<readonly string[]>>;
  readonly setDagRunHistory: Dispatch<SetStateAction<readonly DagRunView[]>>;
  readonly setDagRun: Dispatch<SetStateAction<DagRunView | null>>;
  readonly handleSubmitChatTurn: (
    trimmed: string,
    submission?: ChatTurnSubmission,
    overrides?: ChatTurnSubmissionOverrides,
  ) => Promise<void>;
  readonly t: TFunction;
}

function retryUnboundDagStage(deps: RetryStageDeps, clearDagPause: () => void): void {
  const rerunCtx = buildInMemoryNodeRerunContext({
    dagState: deps.effectiveDagState,
    projectedWaveDag: deps.projectedWaveDag,
    streamSnapshot: deps.streamSnapshot,
    waveIndex: deps.waveIndex,
    targetNodeId: deps.targetNodeId,
  });
  const fallbackPrompt =
    deps.activeDraftTurn?.promptText ?? deps.resolvedActiveThread?.promptText ?? '';
  if (fallbackPrompt.trim().length === 0) {
    deps.setGateError(deps.t('errors.rerunPromptMissing'));
    return;
  }
  clearDagPause();
  // No DagRun record backs this retry, so there are no inspected acceptance criteria to carry.
  void deps.handleSubmitChatTurn(
    fallbackPrompt,
    { kind: 'native', mode: 'dag', count: deps.dagAgentCount },
    {
      modelMode: deps.dagModelMode,
      excludedModelIds: deps.dagExcludedModelIds,
      agentSlots: deps.dagAgentSlots,
      selection: deps.composerSelection,
      approvalMode: deps.approvalMode,
      preferredTitle: deps.activeThreadSummary?.title ?? deps.headerTitle,
      targetWorkspace: deps.activeWorkspace,
      forceNewThread: true,
      openStudio: true,
      ...buildNodeRerunSubmissionFields(rerunCtx),
    },
  );
}

function resolveAuthoritativeRetryTarget(
  deps: RetryStageDeps,
  targetRunId: string,
): {
  readonly parsedRunId: NonNullable<ReturnType<typeof safeParseDagRunId>>;
  readonly targetWorkspace: WorkspaceRecord;
} | null {
  const cachedDagRun =
    deps.dagRun?.dagRunId === targetRunId
      ? deps.dagRun
      : (deps.dagRunHistory.find((item) => item.dagRunId === targetRunId) ?? null);
  const targetWorkspace =
    cachedDagRun !== null
      ? (deps.workspaces.find((w) => w.workspaceId === cachedDagRun.workspaceId) ??
        deps.activeWorkspace)
      : deps.activeWorkspace;
  const parsedRunId = safeParseDagRunId(targetRunId);
  if (
    parsedRunId === null ||
    targetWorkspace === null ||
    targetWorkspace.isLocalDraft ||
    deps.gatewayHealth !== 'online'
  ) {
    return null;
  }
  return { parsedRunId, targetWorkspace };
}

export async function retryFromStageAction(deps: RetryStageDeps): Promise<void> {
  deps.submissionRegistry.abortMatching({
    dagRunId: deps.activeLinkedDagRunId ?? deps.effectiveActiveDagRunId,
    goalId: deps.activeDagGoalId,
  });
  deps.setGateError(null);
  const clearDagPause = (): void => {
    if (deps.activeDagPauseKey !== null) {
      deps.setPausedRunIds((prev) => prev.filter((id) => id !== deps.activeDagPauseKey));
    }
  };

  const targetRunId = deps.activeLinkedDagRunId;
  if (targetRunId === null) {
    retryUnboundDagStage(deps, clearDagPause);
    return;
  }

  const resolvedTarget = resolveAuthoritativeRetryTarget(deps, targetRunId);
  if (resolvedTarget === null) {
    deps.setGateError(deps.t('errors.rerunRunMissing'));
    return;
  }
  const { parsedRunId, targetWorkspace } = resolvedTarget;

  const syncDagRunState = (nextRun: DagRunView): void => {
    deps.setDagRunHistory((prev) => upsertDagRunInHistory(prev, nextRun));
    deps.setDagRun((prev) =>
      prev === null || prev.dagRunId === nextRun.dagRunId ? nextRun : prev,
    );
  };

  const authResult = await loadAuthoritativeDagRetryContext({
    client: deps.client,
    workspaceId: targetWorkspace.workspaceId,
    dagRunId: parsedRunId,
    knownProfiles: deps.profilesRef.current,
    refreshProfiles: deps.refreshProfiles,
    mapInspection: (insp, events, profs) =>
      applyDagRunConsoleMeta(
        mapDagRunInspection(insp, events, profs, null),
        deps.consoleItemMetaByKeyRef.current.get(`dag:${insp.run.dagRunId}`),
      ),
  });
  if (authResult.kind === 'error') {
    if (authResult.dagRun !== undefined) syncDagRunState(authResult.dagRun);
    deps.setGateError(authResult.message);
    return;
  }

  syncDagRunState(authResult.dagRun);

  const rerunCtx = await fetchAndBuildNodeRerunContextForRetry({
    client: deps.client,
    workspaceId: targetWorkspace.workspaceId,
    authoritativeDagRun: authResult.dagRun,
    effectiveDagState: deps.effectiveDagState,
    projectedWaveDag: deps.projectedWaveDag,
    streamSnapshot: deps.streamSnapshot,
    waveIndex: deps.waveIndex,
    targetNodeId: deps.targetNodeId,
    seedCompletedBuffer: (seed) => {
      deps.streamStore.seedCompletedBuffer(seed);
    },
  });

  const planResult = buildDagRetryLaunchPlan({
    targetRunId,
    authoritativeDagRun: authResult.dagRun,
    slots: authResult.slots,
    eventsPrompt: authResult.eventsPrompt,
    existingDagMeta: deps.consoleItemMetaByKeyRef.current.get(`dag:${targetRunId}`),
    existingExecMeta: deps.consoleItemMetaByKeyRef.current.get(`thread:exec-${targetRunId}`),
    discussionSessions: deps.discussionSessions,
    activeThreadParentId: deps.activeThreadSummary?.parentThreadId,
    activeDraftParentId: deps.activeDraftTurn?.parentThreadId,
    activeDraftPrompt: deps.activeDraftTurn?.promptText,
    activeThreadPrompt: deps.resolvedActiveThread?.promptText,
    activeThreadTitle: deps.activeThreadSummary?.title,
    activeThreadFavorite: deps.activeThreadSummary?.favorite,
    defaultExcludedModelIds: deps.dagExcludedModelIds,
    defaultApprovalMode: deps.approvalMode,
  });
  if (planResult.kind === 'error') {
    deps.setGateError(planResult.message);
    return;
  }

  clearDagPause();
  void deps.handleSubmitChatTurn(
    planResult.prompt,
    { kind: 'native', mode: 'dag', count: planResult.count },
    {
      modelMode: 'mixed',
      excludedModelIds: planResult.excludedModelIds,
      agentSlots: mergeDagSlotSubagentPreferences(authResult.slots, deps.dagAgentSlots),
      selection: planResult.selection,
      approvalMode: planResult.approvalMode,
      preferredTitle: planResult.preferredTitle,
      targetWorkspace,
      inheritedFavorite: planResult.inheritedFavorite,
      ...(planResult.parentThreadId !== undefined ? { parentThreadId: planResult.parentThreadId } : {}),
      ...(planResult.planId !== undefined ? { planId: planResult.planId } : {}),
      replacesDagRunId: targetRunId,
      forceNewThread: true,
      openStudio: true,
      autonomousCoordinator: planResult.autonomousCoordinator,
      launchAcceptance: carryForwardLaunchAcceptance(authResult.dagRun.acceptanceCriteria),
      ...buildNodeRerunSubmissionFields(rerunCtx),
    },
  );
}

export async function resumeStudioDagRunAction(params: {
  readonly runId: string;
  readonly activeWorkspace: WorkspaceRecord | null;
  readonly draftThreads: readonly DraftThreadTurn[];
  readonly dagRun: DagRunView | null;
  readonly dagRunHistory: readonly DagRunView[];
  readonly approvalMode: ApprovalMode;
  readonly dagExcludedModelIds: readonly string[];
  readonly client: GatewayClient;
  readonly streamStore: StreamBufferStore;
  readonly submissionRegistry: ThreadSubmissionRegistry;
  readonly setPausedRunIds: Dispatch<SetStateAction<readonly string[]>>;
  readonly setSelectedDagMemberId: Dispatch<SetStateAction<string | null>>;
  readonly setSelectedSnapshotId: Dispatch<SetStateAction<SnapshotId | null>>;
  readonly setGateError: Dispatch<SetStateAction<string | null>>;
  readonly refreshDagRunForThread: (
    workspace: WorkspaceRecord,
    rawRunId: string,
    bindObservableStreams: boolean,
    selectAsActiveRun?: boolean,
  ) => Promise<void>;
}): Promise<void> {
  const { runId } = params;
  const ws =
    params.activeWorkspace !== null && !params.activeWorkspace.isLocalDraft
      ? params.activeWorkspace
      : null;
  const resumeThreadId =
    params.draftThreads.find((d) => d.dagRunId === runId)?.threadId ?? `exec-${runId}`;
  const targetRun =
    params.dagRun?.dagRunId === runId
      ? params.dagRun
      : params.dagRunHistory.find((r) => r.dagRunId === runId);
  await executeStudioDagResume({
    rawDagRunId: runId,
    executionPlan: targetRun?.executionPlan,
    client: params.client,
    scope: ws?.scope,
    workspaceHostPath: ws === null ? null : resolveWorkspaceHostPath(ws),
    approvalMode: resolveRunApprovalMode(runId, params.approvalMode),
    excludedModelIds: params.dagExcludedModelIds,
    acquireController: (parsedId) =>
      params.submissionRegistry.replaceForRun({
        threadId: resumeThreadId,
        mode: 'dag',
        dagRunId: parsedId,
      }),
    releaseController: (_parsedId, ctrl) => {
      params.submissionRegistry.complete(resumeThreadId, ctrl);
    },
    clearPausedRunId: (id) => {
      params.setPausedRunIds((prev) => prev.filter((item) => item !== id));
    },
    onRefreshRun: (id) => {
      if (ws !== null) void params.refreshDagRunForThread(ws, id, false, false);
    },
    onFocusMemberSnapshot: (memberId, snapshotId) => {
      params.setSelectedDagMemberId(memberId);
      params.setSelectedSnapshotId(snapshotId);
    },
    onOpenSnapshotStream: (snapshotId, filter) => {
      if (ws?.scope !== undefined && ws.scope !== null) {
        params.streamStore.ensureStream({
          client: params.client,
          workspaceId: ws.scope.workspace_id,
          snapshotId,
          filter,
        });
      }
    },
    onError: params.setGateError,
  });
}

export async function pauseStudioRunAction(params: {
  readonly activeWorkspace: WorkspaceRecord | null;
  readonly activeLinkedDagRunId: string | null;
  readonly effectiveActiveDagRunId: string | null;
  readonly activeDagGoalId: string | null;
  readonly activeDagPauseKey: string | null;
  readonly activeDraftTurn: DraftThreadTurn | null;
  readonly gatewayHealth: GatewayHealthTone;
  readonly client: GatewayClient;
  readonly submissionRegistry: ThreadSubmissionRegistry;
  readonly setDraftThreads: Dispatch<SetStateAction<readonly DraftThreadTurn[]>>;
  readonly setPausedRunIds: Dispatch<SetStateAction<readonly string[]>>;
  readonly setGateError: Dispatch<SetStateAction<string | null>>;
  readonly refreshDagRunForThread: (
    workspace: WorkspaceRecord,
    rawRunId: string,
    bindObservableStreams: boolean,
    selectAsActiveRun?: boolean,
  ) => Promise<void>;
}): Promise<void> {
  const ws =
    params.activeWorkspace !== null && !params.activeWorkspace.isLocalDraft
      ? params.activeWorkspace
      : null;
  await executeDagRunPause({
    targetDagRunId: params.activeLinkedDagRunId,
    pauseTarget: {
      dagRunId: params.activeLinkedDagRunId ?? params.effectiveActiveDagRunId,
      goalId: params.activeDagGoalId,
      ...(params.activeDraftTurn?.executionMode === 'dag'
        ? { threadId: params.activeDraftTurn.threadId }
        : {}),
    },
    pauseKey: params.activeDagPauseKey,
    workspaceId: ws?.workspaceId ?? null,
    gatewayOnline: params.gatewayHealth === 'online',
    client: params.client,
    submissionRegistry: params.submissionRegistry,
    setDraftThreads: params.setDraftThreads,
    setPausedRunIds: params.setPausedRunIds,
    onRefreshRun: (id) => {
      if (ws !== null) void params.refreshDagRunForThread(ws, id, false, false);
    },
    onGateError: params.setGateError,
  });
}

export async function postDagRunEventAction(params: {
  readonly body: string;
  readonly dagRun: DagRunView | null;
  readonly activeWorkspace: WorkspaceRecord | null;
  readonly profiles: readonly AgentProfileView[];
  readonly realtimeStore: RealtimeSyncStore;
  readonly client: GatewayClient;
  readonly loadWorkspaceDetail: (
    workspace: WorkspaceRecord,
    knownProfiles: readonly AgentProfileView[],
  ) => Promise<void>;
}): Promise<void> {
  if (params.dagRun === null || params.activeWorkspace === null) {
    throw new Error('Active DAG run and workspace are required to post a DAG run event.');
  }
  params.realtimeStore.assertMutationsUnlocked();
  await params.client.postDagRunEvent(
    params.activeWorkspace.workspaceId,
    parseDagRunId(params.dagRun.dagRunId),
    {
      eventId: parseDagRunEventId(globalThis.crypto.randomUUID()),
      authorMemberId: null,
      body: params.body,
    },
  );
  await params.loadWorkspaceDetail(params.activeWorkspace, params.profiles);
}

export async function convergeCandidateAction(params: {
  readonly dagRun: DagRunView | null;
  readonly activeWorkspace: WorkspaceRecord | null;
  readonly profiles: readonly AgentProfileView[];
  readonly realtimeStore: RealtimeSyncStore;
  readonly client: GatewayClient;
  readonly setGateError: Dispatch<SetStateAction<string | null>>;
  readonly setIsConverging: Dispatch<SetStateAction<boolean>>;
  readonly loadWorkspaceDetail: (
    workspace: WorkspaceRecord,
    knownProfiles: readonly AgentProfileView[],
  ) => Promise<void>;
  readonly t: TFunction;
}): Promise<void> {
  if (params.dagRun === null || params.activeWorkspace === null) {
    params.setGateError(params.t('errors.converge'));
    return;
  }
  params.realtimeStore.assertMutationsUnlocked();
  params.setGateError(null);
  params.setIsConverging(true);
  try {
    if (
      params.dagRun.convergedCommitOid === null ||
      params.dagRun.convergedTreeBlake3Hex === null ||
      params.dagRun.convergedDiffDigestHex === null
    ) {
      params.setGateError(params.t('errors.convergeMissingDigests'));
      return;
    }
    await params.client.convergeDagRun(
      params.activeWorkspace.workspaceId,
      parseDagRunId(params.dagRun.dagRunId),
      {
        requestId: createRequestId(),
        convergedCommitOid: params.dagRun.convergedCommitOid,
        convergedTreeBlake3Hex: params.dagRun.convergedTreeBlake3Hex,
        convergedDiffDigestHex: params.dagRun.convergedDiffDigestHex,
        targetState: 'CANDIDATE_READY',
        stageCandidateOnly: true,
      },
    );
    await params.loadWorkspaceDetail(params.activeWorkspace, params.profiles);
  } catch (error: unknown) {
    params.setGateError(error instanceof Error ? error.message : params.t('errors.converge'));
  } finally {
    params.setIsConverging(false);
  }
}

export async function forgeSettleAction(params: {
  readonly dagRun: DagRunView | null;
  readonly activeWorkspace: WorkspaceRecord | null;
  readonly profiles: readonly AgentProfileView[];
  readonly realtimeStore: RealtimeSyncStore;
  readonly client: GatewayClient;
  readonly setGateError: Dispatch<SetStateAction<string | null>>;
  readonly setIsSettling: Dispatch<SetStateAction<boolean>>;
  readonly loadWorkspaceDetail: (
    workspace: WorkspaceRecord,
    knownProfiles: readonly AgentProfileView[],
  ) => Promise<void>;
  readonly t: TFunction;
}): Promise<void> {
  if (params.dagRun === null || params.activeWorkspace === null) {
    params.setGateError(params.t('errors.settle'));
    return;
  }
  params.realtimeStore.assertMutationsUnlocked();
  params.setGateError(null);
  params.setIsSettling(true);
  try {
    await params.client.settleDagRun(
      params.activeWorkspace.workspaceId,
      parseDagRunId(params.dagRun.dagRunId),
      createRequestId(),
    );
    await params.loadWorkspaceDetail(params.activeWorkspace, params.profiles);
  } catch (error: unknown) {
    params.setGateError(error instanceof Error ? error.message : params.t('errors.settle'));
  } finally {
    params.setIsSettling(false);
  }
}
