import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { TFunction } from 'i18next';
import { resolveConsoleLaunchExecutionContract } from '../../shared/executionContracts';
import type { NodeId, SnapshotId } from '../../shared/ids';
import {
  resolveEffectiveApprovalMode,
  saveRunApprovalMode,
} from '../api/approvalModeStorage';
import {
  applyMemberOutcomeToNativeCard,
  createDagRunLiveSyncController,
  mergeNativeCardAgentsOnRun,
  retireReplacedDagRun,
} from '../api/dagRunLiveSyncHelpers';
import type { GatewayClient } from '../api/gatewayClient';
import {
  runComposerDag,
  type ComposerAgentSlotSpec,
  type ComposerDagAuthority,
  type ComposerDagRunMember,
  type ComposerDagTarget,
} from '../api/runComposerDag';
import type {
  ConsoleItemMeta,
  DagRun,
  DagRunTerminalDisposition,
} from '../api/types';
import { persistDagLaunchMetadata } from '../components/center/dagLaunchMetadata';
import {
  resolveNativeRunAutonomousFlags,
  resolveSubmissionAgentSlots,
} from '../components/center/dagNodeSubagentSlots';
import { finalizeNativeCardAndNotify } from '../components/center/dagOutcomeFinalization';
import type { DiscussionSessionSnapshot } from '../components/center/DiscussionRoom';
import type { IsolatedComposerHandle } from '../components/center/IsolatedFloatingComposer';
import { isModelExcluded } from '../components/center/orchestrationPromptBuilders';
import type { DraftThreadTurn } from '../components/center/scheduledNavigation';
import { applyReusedSnapshotSeed } from '../components/center/snapshotRestoreHelpers';
import type { ThreadSubmissionRegistry } from '../components/center/threadSubmissionRegistry';
import { appendDagImagePathsNote } from '../components/common/imageAttachments';
import type { GatewayHealthTone, RailDestination } from '../components/rail/LeftIconRail';
import type {
  ActiveThreadView,
  ApprovalMode,
  ChatOrchestrationCardView,
  ChatTurnMessageView,
  DagRunView,
  ThreadSummary,
  WorkspaceTabId,
} from '../components/types/uiModels';
import {
  isExecutionModelModeAllowed,
  type ExecutionModelMode,
} from '../config/executionModelMode';
import type { RealtimeSyncStore } from '../stores/realtimeSyncStore';
import type { StreamBufferStore } from '../stores/streamBufferStore';
import {
  currentTimeMs,
  isAborted,
  safeParseNodeId,
  type ChatTurnSubmission,
  type ChatTurnSubmissionOverrides,
  type ComposerSelectionState,
  type WorkspaceRecord,
} from './appContracts';
import { resolveComposerLaunchTarget } from './dagRunViewMappers';
import { discussionResponseToSnapshot } from './discussionSnapshotMappers';
import { resolveWorkspaceHostPath } from './workspaceRecordMappers';

export interface ChatTurnExecutionDeps {
  readonly client: GatewayClient;
  readonly streamStore: StreamBufferStore;
  readonly realtimeStore: RealtimeSyncStore;
  readonly submissionRegistry: ThreadSubmissionRegistry;
  readonly gatewayHealth: GatewayHealthTone;
  readonly centerView: RailDestination;
  readonly centerViewRef: RefObject<RailDestination>;
  readonly activeThreadIdRef: RefObject<string | null>;
  readonly composerBridgeRef: RefObject<IsolatedComposerHandle | null>;
  readonly consoleItemMetaByKeyRef: RefObject<Map<string, ConsoleItemMeta>>;
  readonly dismissedDagRunIdsRef: RefObject<Set<string>>;
  readonly dismissedThreadIdsRef: RefObject<Set<string>>;
  readonly workspaces: readonly WorkspaceRecord[];
  readonly activeWorkspace: WorkspaceRecord | null;
  readonly discussionSessions: readonly DiscussionSessionSnapshot[];
  readonly draftThreads: readonly DraftThreadTurn[];
  readonly activeDraftTurn: DraftThreadTurn | null;
  readonly resolvedActiveThread: ActiveThreadView | null;
  readonly activeThreadSummary: ThreadSummary | null;
  readonly equippedSkillIds: readonly string[];
  readonly approvalMode: ApprovalMode;
  readonly composerSelection: ComposerSelectionState;
  readonly dagModelMode: ExecutionModelMode;
  readonly dagExcludedModelIds: readonly string[];
  readonly unavailableModelIds?: readonly string[] | undefined;
  readonly selectedDagTeamId?: string | null | undefined;
  readonly selectedDagOrganizationId?: string | null | undefined;
  readonly dagAgentSlots: readonly ComposerAgentSlotSpec[];
  readonly dagAuthority: ComposerDagAuthority;
  readonly dagTarget: ComposerDagTarget;
  readonly setDraftThreads: Dispatch<SetStateAction<readonly DraftThreadTurn[]>>;
  readonly setActiveThreadId: Dispatch<SetStateAction<string | null>>;
  readonly setEquippedSkillIds: Dispatch<SetStateAction<readonly string[]>>;
  readonly setCenterView: Dispatch<SetStateAction<RailDestination>>;
  readonly setDagStudioOpen: Dispatch<SetStateAction<boolean>>;
  readonly setWorkspacePaneOpen: Dispatch<SetStateAction<boolean>>;
  readonly setWorkspaceTab: Dispatch<SetStateAction<WorkspaceTabId>>;
  readonly setSelectedNodeId: Dispatch<SetStateAction<string | null>>;
  readonly setSelectedSnapshotId: Dispatch<SetStateAction<SnapshotId | null>>;
  readonly setSelectedDagMemberId: Dispatch<SetStateAction<string | null>>;
  readonly setExpandedWorkspaceIds: Dispatch<SetStateAction<readonly string[]>>;
  readonly setPausedRunIds: Dispatch<SetStateAction<readonly string[]>>;
  readonly setThreadsByWorkspace: Dispatch<
    SetStateAction<ReadonlyMap<string, readonly ThreadSummary[]>>
  >;
  readonly setDagRunHistory: Dispatch<SetStateAction<readonly DagRunView[]>>;
  readonly setDagRun: Dispatch<SetStateAction<DagRunView | null>>;
  readonly setActiveDagRunId: Dispatch<SetStateAction<string | null>>;
  readonly ensureWorkspaceScopeReady: (
    target: WorkspaceRecord | null,
    signal?: AbortSignal,
  ) => Promise<WorkspaceRecord | null>;
  readonly refreshProfiles: () => Promise<readonly unknown[]>;
  readonly refreshDagRunForThread: (
    workspace: WorkspaceRecord,
    rawRunId: string,
    bindObservableStreams: boolean,
    selectAsActiveRun?: boolean,
  ) => Promise<void>;
  readonly loadForgeDagForWorkspace: (
    workspace: WorkspaceRecord,
    preferredGoalId: string | null,
  ) => Promise<void>;
  readonly handleDiscussionSessionChange: (snapshot: DiscussionSessionSnapshot) => void;
  readonly t: TFunction;
}

export interface PreparedSubmissionContext {
  readonly threadId: string;
  readonly controller: AbortController;
  readonly content: string;
  readonly attachedCopy: readonly string[];
  readonly selectedMode: ExecutionModelMode | null;
  readonly runExclusions: readonly string[];
  readonly selection: ComposerSelectionState;
  readonly effectiveWorkspace: WorkspaceRecord | null;
  readonly parentIsUnscopedRecent: boolean;
  readonly workspaceId: WorkspaceRecord['workspaceId'] | null;
  readonly workspaceName: string;
  readonly resolvedTitle: string;
  readonly modeLabel: string | null;
  readonly priorThreadDraft: DraftThreadTurn | null;
  readonly userMessage: ChatTurnMessageView;
}

export interface MessageWriters {
  readonly updateMessages: (
    transform: (messages: readonly ChatTurnMessageView[]) => readonly ChatTurnMessageView[],
    awaitingReply: boolean,
  ) => void;
  readonly appendAssistant: (message: ChatTurnMessageView) => void;
  readonly setNativeCard: (next: ChatOrchestrationCardView) => void;
  readonly getNativeCard: () => ChatOrchestrationCardView | undefined;
  readonly appendResponse: (
    response: Awaited<ReturnType<GatewayClient['sendConsoleChat']>>,
  ) => void;
}

export interface NativeTrackingState {
  nativeAttempted: boolean;
  observedDisposition: DagRunTerminalDisposition | null;
  settledStateSeen: boolean;
}

function applyNativeRunStudioView(params: {
  readonly deps: ChatTurnExecutionDeps;
  readonly run: DagRun;
  readonly targetGoalId: string | null;
  readonly stillViewingThread: boolean;
  readonly loadedForgeDagForRunIds: Set<string>;
  readonly targetReadyWorkspace: WorkspaceRecord;
}): void {
  const { deps, run, targetGoalId, stillViewingThread } = params;
  if (stillViewingThread) {
    deps.setWorkspaceTab('dag');
    deps.setDagStudioOpen(true);
    deps.setWorkspacePaneOpen(false);
    deps.setActiveDagRunId(
      targetGoalId !== null ? `dag-${targetGoalId}` : `dag-run-${run.dagRunId}`,
    );
  }
  if (!params.loadedForgeDagForRunIds.has(run.dagRunId)) {
    params.loadedForgeDagForRunIds.add(run.dagRunId);
    void deps.loadForgeDagForWorkspace(params.targetReadyWorkspace, targetGoalId);
  }
}

function retireAndPersistNativeRunLaunch(params: {
  readonly deps: ChatTurnExecutionDeps;
  readonly ctx: PreparedSubmissionContext;
  readonly overrides: ChatTurnSubmissionOverrides | undefined;
  readonly targetReadyWorkspace: WorkspaceRecord;
  readonly persistedRunMetaIds: Set<string>;
  readonly targetGoalId: string | null;
  readonly run: DagRun;
}): void {
  const { deps, ctx, overrides, targetReadyWorkspace, targetGoalId, run } = params;
  const replacedRunId =
    overrides?.replacesDagRunId !== undefined && overrides.replacesDagRunId !== run.dagRunId
      ? overrides.replacesDagRunId
      : null;
  if (replacedRunId !== null) {
    retireReplacedDagRun({
      replacedRunId,
      workspaceId: targetReadyWorkspace.workspaceId,
      resolvedTitle: ctx.resolvedTitle,
      parentThreadId: overrides?.parentThreadId,
      nowMs: currentTimeMs(),
      client: deps.client,
      consoleItemMetaByKey: deps.consoleItemMetaByKeyRef.current,
      dismissedDagRunIds: deps.dismissedDagRunIdsRef.current,
      dismissedThreadIds: deps.dismissedThreadIdsRef.current,
      setThreadsByWorkspace: deps.setThreadsByWorkspace,
      setDagRunHistory: deps.setDagRunHistory,
      setDagRun: deps.setDagRun,
    });
  }
  deps.setDraftThreads((previous) =>
    previous.map((draft) =>
      draft.threadId === ctx.threadId
        ? { ...draft, dagRunId: run.dagRunId, goalId: targetGoalId }
        : draft,
    ),
  );
  if (!params.persistedRunMetaIds.has(run.dagRunId)) {
    params.persistedRunMetaIds.add(run.dagRunId);
    persistDagLaunchMetadata({
      dagRunId: run.dagRunId,
      threadId: ctx.threadId,
      workspaceId: targetReadyWorkspace.workspaceId,
      resolvedTitle: ctx.resolvedTitle,
      parentThreadId: overrides?.parentThreadId ?? null,
      replacedRunId,
      planId: overrides?.planId,
      isFavorite: overrides?.inheritedFavorite ?? false,
      nowMs: currentTimeMs(),
      client: deps.client,
      consoleItemMetaByKey: deps.consoleItemMetaByKeyRef.current,
      onDiscussionUpdated: (updated) => {
        deps.handleDiscussionSessionChange(discussionResponseToSnapshot(updated));
      },
    });
  }
}

function handleNativeDagRunObserved(params: {
  readonly deps: ChatTurnExecutionDeps;
  readonly ctx: PreparedSubmissionContext;
  readonly overrides: ChatTurnSubmissionOverrides | undefined;
  readonly targetReadyWorkspace: WorkspaceRecord;
  readonly targetGoalId: string | null;
  readonly writers: MessageWriters;
  readonly runLiveSync: ReturnType<typeof createDagRunLiveSyncController>;
  readonly persistedRunMetaIds: Set<string>;
  readonly loadedForgeDagForRunIds: Set<string>;
  readonly tracking: NativeTrackingState;
  readonly run: DagRun;
  readonly members: readonly ComposerDagRunMember[];
}): void {
  const { deps, ctx, overrides, targetReadyWorkspace, targetGoalId, run, members } = params;
  if (ctx.controller.signal.aborted) return;

  params.tracking.settledStateSeen =
    params.tracking.settledStateSeen || run.state === 'SETTLED' || run.state === 'CANDIDATE_READY';
  saveRunApprovalMode(
    run.dagRunId,
    resolveEffectiveApprovalMode(overrides?.approvalMode, deps.approvalMode),
  );
  if (members.length > 0 && typeof deps.client.listProfiles === 'function') {
    void deps.refreshProfiles();
  }
  params.runLiveSync.handleRun(run, members);
  deps.setPausedRunIds((prev) =>
    prev.includes(run.dagRunId) ? prev.filter((id) => id !== run.dagRunId) : prev,
  );
  deps.submissionRegistry.bindRunIds(ctx.threadId, ctx.controller, {
    dagRunId: run.dagRunId,
    goalId: targetGoalId,
  });

  retireAndPersistNativeRunLaunch({
    deps,
    ctx,
    overrides,
    targetReadyWorkspace,
    persistedRunMetaIds: params.persistedRunMetaIds,
    targetGoalId,
    run,
  });

  params.writers.setNativeCard(
    mergeNativeCardAgentsOnRun({
      previousCard: params.writers.getNativeCard(),
      run,
      members,
      modelLabel: ctx.selection.modelId,
      effectLabel: ctx.selection.effect,
      ...(targetGoalId !== null ? { goalId: targetGoalId } : {}),
    }),
  );

  applyNativeRunStudioView({
    deps,
    run,
    targetGoalId,
    stillViewingThread: deps.activeThreadIdRef.current === ctx.threadId,
    loadedForgeDagForRunIds: params.loadedForgeDagForRunIds,
    targetReadyWorkspace,
  });
}

function syncUpgradedDraftWorkspace(
  deps: ChatTurnExecutionDeps,
  ctx: PreparedSubmissionContext,
  readyWorkspace: WorkspaceRecord | null,
): void {
  if (readyWorkspace === null || ctx.parentIsUnscopedRecent) return;
  if (readyWorkspace.workspaceId !== ctx.workspaceId) {
    deps.setDraftThreads((previous) =>
      previous.map((draft) =>
        draft.threadId === ctx.threadId
          ? { ...draft, workspaceId: readyWorkspace.workspaceId }
          : draft,
      ),
    );
  }
  deps.setExpandedWorkspaceIds((prev) =>
    prev.includes(readyWorkspace.workspaceId) ? prev : [...prev, readyWorkspace.workspaceId],
  );
}

async function validateAndPrepareNativeWorkspace(params: {
  readonly deps: ChatTurnExecutionDeps;
  readonly ctx: PreparedSubmissionContext;
}): Promise<{
  readonly readyWorkspace: WorkspaceRecord;
  readonly scope: NonNullable<WorkspaceRecord['scope']>;
  readonly registeredScope: NonNullable<WorkspaceRecord['registeredScope']>;
  readonly provider: 'codex' | 'agy' | 'claude';
} | null> {
  const { deps, ctx } = params;
  deps.realtimeStore.assertMutationsUnlocked();
  const modelAllowed =
    ctx.selectedMode !== null &&
    isExecutionModelModeAllowed(ctx.selectedMode, ctx.selection.modelId) &&
    !isModelExcluded(ctx.selection.modelId, ctx.runExclusions);
  if (!modelAllowed) throw new Error(deps.t('errors.noModelForMode'));

  const readyWorkspace = await deps.ensureWorkspaceScopeReady(
    ctx.effectiveWorkspace,
    ctx.controller.signal,
  );
  if (ctx.controller.signal.aborted) return null;
  syncUpgradedDraftWorkspace(deps, ctx, readyWorkspace);

  const scope = readyWorkspace?.scope ?? null;
  const registeredScope = readyWorkspace?.registeredScope ?? null;
  if (
    deps.gatewayHealth !== 'online' ||
    readyWorkspace === null ||
    scope === null ||
    registeredScope?.active !== true
  ) {
    throw new Error(deps.t('errors.selectRegisteredWorkspace'));
  }
  const provider = ctx.selection.provider;
  if (provider !== 'codex' && provider !== 'agy' && provider !== 'claude') {
    throw new Error(deps.t('errors.selectSupportedModel'));
  }
  return { readyWorkspace, scope, registeredScope, provider };
}

function buildNativeDagRunObserver(params: {
  readonly deps: ChatTurnExecutionDeps;
  readonly ctx: PreparedSubmissionContext;
  readonly overrides: ChatTurnSubmissionOverrides | undefined;
  readonly readyWorkspace: WorkspaceRecord;
  readonly scope: NonNullable<WorkspaceRecord['scope']>;
  readonly targetGoalId: string | null;
  readonly targetNodeId: NodeId | null;
  readonly autonomousCoordinator: boolean;
  readonly writers: MessageWriters;
  readonly runLiveSync: ReturnType<typeof createDagRunLiveSyncController>;
  readonly persistedRunMetaIds: Set<string>;
  readonly loadedForgeDagForRunIds: Set<string>;
  readonly tracking: NativeTrackingState;
}): NonNullable<Parameters<typeof runComposerDag>[0]['observer']> {
  const { deps, ctx, scope, writers, runLiveSync, tracking } = params;
  return {
    onCreateRequested: () => {
      tracking.nativeAttempted = true;
    },
    onRun: (run, members) =>
      handleNativeDagRunObserved({
        deps,
        ctx,
        overrides: params.overrides,
        targetReadyWorkspace: params.readyWorkspace,
        targetGoalId: params.targetGoalId,
        writers,
        runLiveSync,
        persistedRunMetaIds: params.persistedRunMetaIds,
        loadedForgeDagForRunIds: params.loadedForgeDagForRunIds,
        tracking,
        run,
        members,
      }),
    onSnapshot: (member, snapshotId, filter) => {
      const currentCard = writers.getNativeCard();
      if (currentCard === undefined || ctx.controller.signal.aborted) return;
      const streamNodeId =
        params.targetNodeId ?? safeParseNodeId(member.memberId) ?? undefined;
      deps.streamStore.ensureStream({
        client: deps.client,
        workspaceId: scope.workspace_id,
        snapshotId,
        filter,
        ...(streamNodeId !== undefined ? { nodeId: streamNodeId } : {}),
      });
      runLiveSync.handleSnapshot(member, snapshotId);
      const alreadyBound = currentCard.agents.some(
        (agent) => agent.agentId === member.memberId && agent.snapshotId === snapshotId,
      );
      if (alreadyBound) return;
      writers.setNativeCard({
        ...currentCard,
        agents: currentCard.agents.map((agent) =>
          agent.agentId === member.memberId ? { ...agent, snapshotId, status: 'ACTIVE' } : agent,
        ),
      });
    },
    onReusedSnapshot: (member, snapshotId, reusedText) => {
      applyReusedSnapshotSeed({
        memberId: member.memberId,
        snapshotId,
        workspaceId: scope.workspace_id,
        reusedText,
        seedCompletedBuffer: (seed) => deps.streamStore.seedCompletedBuffer(seed),
      });
      const currentCard = writers.getNativeCard();
      if (currentCard !== undefined) {
        writers.setNativeCard({
          ...currentCard,
          agents: currentCard.agents.map((a) =>
            a.agentId === member.memberId ? { ...a, snapshotId, status: 'DONE' } : a,
          ),
        });
      }
    },
    onOutcome: (member, status, detail) => {
      const currentCard = writers.getNativeCard();
      if (currentCard === undefined || ctx.controller.signal.aborted) return;
      runLiveSync.handleOutcome(member);
      writers.setNativeCard(
        applyMemberOutcomeToNativeCard({
          card: currentCard,
          memberId: member.memberId,
          status,
          detail,
          autonomousCoordinator: params.autonomousCoordinator,
        }),
      );
    },
    onDisposition: (disposition) => {
      tracking.observedDisposition = disposition;
    },
  };
}

function buildNativeLaunchInput(params: {
  readonly deps: ChatTurnExecutionDeps;
  readonly ctx: PreparedSubmissionContext;
  readonly trimmed: string;
  readonly submission: Extract<ChatTurnSubmission, { readonly kind: 'native' }>;
  readonly overrides: ChatTurnSubmissionOverrides | undefined;
}) {
  const { deps, ctx, submission, overrides } = params;
  const { hasDagTarget, targetInput } = resolveComposerLaunchTarget(deps.dagTarget);
  const targetGoalId = hasDagTarget ? deps.dagTarget.goalId.trim() : null;
  const targetNodeId =
    hasDagTarget && deps.dagTarget.nodeId.trim().length > 0
      ? safeParseNodeId(deps.dagTarget.nodeId.trim())
      : null;
  const baseComposedPrompt =
    params.trimmed.length === 0
      ? ctx.content
      : [ctx.content, ...ctx.attachedCopy.map((id) => '$' + id)].join('\n');
  const composedPrompt = appendDagImagePathsNote(
    baseComposedPrompt,
    overrides?.imagePaths ?? [],
  );
  const effectiveRunSlots = resolveSubmissionAgentSlots(
    overrides?.agentSlots,
    deps.dagAgentSlots,
  );
  const { autonomousCoordinator, expectedDagMemberCount } = resolveNativeRunAutonomousFlags({
    hasExplicitDagTarget: hasDagTarget,
    startFromWaveIndex: overrides?.startFromWaveIndex,
    effectiveRunSlots,
    count: submission.count,
    forceAutonomousCoordinator: overrides?.autonomousCoordinator,
  });
  return {
    hasDagTarget,
    targetGoalId,
    targetNodeId,
    targetInput,
    composedPrompt,
    effectiveRunSlots,
    autonomousCoordinator,
    expectedDagMemberCount,
    stagedDagWaves: !hasDagTarget,
  };
}

export async function runNativeOrchestrationSubmission(params: {
  readonly deps: ChatTurnExecutionDeps;
  readonly ctx: PreparedSubmissionContext;
  readonly trimmed: string;
  readonly submission: Extract<ChatTurnSubmission, { readonly kind: 'native' }>;
  readonly overrides: ChatTurnSubmissionOverrides | undefined;
  readonly writers: MessageWriters;
  readonly tracking: NativeTrackingState;
}): Promise<void> {
  const { deps, ctx, submission, overrides, writers, tracking } = params;
  const prepared = await validateAndPrepareNativeWorkspace({ deps, ctx });
  if (prepared === null) return;
  const { readyWorkspace, scope, registeredScope, provider } = prepared;

  const launch = buildNativeLaunchInput({ deps, ctx, trimmed: params.trimmed, submission, overrides });
  const loadedForgeDagForRunIds = new Set<string>();
  const persistedRunMetaIds = new Set<string>();
  const runLiveSync = createDagRunLiveSyncController({
    expectedDagMemberCount: launch.expectedDagMemberCount,
    refreshRun: (runId) => {
      void deps.refreshDagRunForThread(readyWorkspace, runId, false, false);
    },
    onAutoFocusDagMember: (memberId, snapshotId) => {
      if (deps.activeThreadIdRef.current === ctx.threadId) {
        deps.setSelectedDagMemberId(memberId);
        deps.setSelectedSnapshotId(snapshotId);
      }
    },
  });

  try {
    await runComposerDag({
      client: deps.client,
      scope,
      registeredScope,
      authority: deps.dagAuthority,
      ...launch.targetInput,
      count: submission.count,
      provider,
      modelId: ctx.selection.modelId,
      effect: ctx.selection.effect,
      autonomousCoordinator: launch.autonomousCoordinator,
      agentSlots: launch.effectiveRunSlots,
      excludedModelIds: ctx.runExclusions,
      approvalMode: overrides?.approvalMode ?? deps.approvalMode,
      workspaceHostPath: resolveWorkspaceHostPath(readyWorkspace),
      ...resolveConsoleLaunchExecutionContract({
        autonomousCoordinator: launch.autonomousCoordinator,
      }),
      stagedDagWaves: launch.stagedDagWaves,
      startFromWaveIndex: overrides?.startFromWaveIndex,
      priorWaveContext: overrides?.priorWaveContext,
      reusedRosterNames: overrides?.reusedRosterNames,
      reusedOutputsByRosterName: overrides?.reusedOutputsByRosterName,
      teamId: overrides?.teamId !== undefined ? overrides.teamId : deps.selectedDagTeamId,
      organizationId:
        overrides?.teamId !== undefined ? overrides.organizationId : deps.selectedDagOrganizationId,
      launchAcceptance: overrides?.launchAcceptance,
      prompt: launch.composedPrompt,
      signal: ctx.controller.signal,
      observer: buildNativeDagRunObserver({
        deps,
        ctx,
        overrides,
        readyWorkspace,
        scope,
        targetGoalId: launch.targetGoalId,
        targetNodeId: launch.targetNodeId,
        autonomousCoordinator: launch.autonomousCoordinator,
        writers,
        runLiveSync,
        persistedRunMetaIds,
        loadedForgeDagForRunIds,
        tracking,
      }),
    });
    const finalizedCard = finalizeNativeCardAndNotify({
      nativeCard: writers.getNativeCard(),
      aborted: ctx.controller.signal.aborted,
      observedDisposition: tracking.observedDisposition,
      settledStateSeen: tracking.settledStateSeen,
      title: ctx.resolvedTitle,
      threadId: ctx.threadId,
    });
    if (finalizedCard !== undefined) writers.setNativeCard(finalizedCard);
  } finally {
    runLiveSync.handleFinally(writers.getNativeCard()?.runId ?? null);
    if (!isAborted(ctx.controller.signal) && launch.targetGoalId !== null) {
      void deps.loadForgeDagForWorkspace(readyWorkspace, launch.targetGoalId);
    }
  }
}
