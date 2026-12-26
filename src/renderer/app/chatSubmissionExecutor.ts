import { toConsoleChatWireApprovalMode } from '../api/approvalModeStorage';
import type { GatewayClient } from '../api/gatewayClient';
import { dispatchConsoleChatWithLiveStatus } from '../components/center/chatThreadIsolation';
import {
  notifyChatReplyIfLongOrUnfocused,
  notifyExecutionOutcome,
} from '../components/center/executionNotifications';
import {
  isModelExcluded,
  resolveAllowedBenchmarkModel,
} from '../components/center/orchestrationPromptBuilders';
import {
  applySubmittedUserMessageToDrafts,
  buildInThreadDagFollowupMessage,
  resolveChatSubmissionDraft,
} from '../components/center/threadChatContinuity';
import { resolveUniqueThreadId } from '../components/center/threadSubmissionRegistry';
import type {
  ChatOrchestrationCardView,
  ChatTurnMessageView,
} from '../components/types/uiModels';
import {
  executionModelExclusions,
  isExecutionModelModeAllowed,
  type ExecutionModelMode,
} from '../config/executionModelMode';
import {
  currentTimeMs,
  isAbortError,
  isCliAvailabilityError,
  type ChatTurnSubmission,
  type ChatTurnSubmissionOverrides,
  type ComposerSelectionState,
  type WorkspaceRecord,
} from './appContracts';
import {
  runNativeOrchestrationSubmission,
  type ChatTurnExecutionDeps,
  type MessageWriters,
  type NativeTrackingState,
  type PreparedSubmissionContext,
} from './nativeOrchestrationExecutor';
import {
  discussionBelongsToWorkspace,
  resolveWorkspaceHostPath,
} from './workspaceRecordMappers';

export type { ChatTurnExecutionDeps };

function resolveEffectiveSelection(
  selectedMode: ExecutionModelMode | null,
  runExclusions: readonly string[],
  baseSelection: ComposerSelectionState,
): ComposerSelectionState {
  const modeOk = selectedMode === null || isExecutionModelModeAllowed(selectedMode, baseSelection.modelId);
  if (modeOk && !isModelExcluded(baseSelection.modelId, runExclusions)) {
    return baseSelection;
  }
  const model = resolveAllowedBenchmarkModel(baseSelection.modelId, runExclusions);
  return { modelId: model.id, provider: model.provider, effect: model.defaultEffect, fastMode: false };
}

function resolveSubmissionModelConfig(
  deps: ChatTurnExecutionDeps,
  submission: ChatTurnSubmission,
  overrides: ChatTurnSubmissionOverrides | undefined,
): {
  readonly selectedMode: ExecutionModelMode | null;
  readonly runExclusions: readonly string[];
  readonly selection: ComposerSelectionState;
} {
  const selectedMode =
    submission.kind === 'native' ? (overrides?.modelMode ?? deps.dagModelMode) : null;
  const unavailableExclusions = deps.unavailableModelIds ?? [];
  const runExclusions =
    selectedMode === null
      ? unavailableExclusions
      : Array.from(
          new Set([
            ...executionModelExclusions(selectedMode, overrides?.excludedModelIds ?? deps.dagExcludedModelIds),
            ...unavailableExclusions,
          ]),
        );
  const effectiveAgentSlots =
    submission.kind === 'native' ? (overrides?.agentSlots ?? deps.dagAgentSlots) : undefined;
  const coordinatorSlot = effectiveAgentSlots?.[0];
  const baseSelection: ComposerSelectionState =
    coordinatorSlot !== undefined
      ? {
          modelId: coordinatorSlot.modelId,
          provider: coordinatorSlot.provider,
          effect: coordinatorSlot.effect,
          fastMode: false,
        }
      : (overrides?.selection ?? deps.composerSelection);
  return {
    selectedMode,
    runExclusions,
    selection: resolveEffectiveSelection(selectedMode, runExclusions, baseSelection),
  };
}

function resolveSubmissionWorkspaceScope(
  deps: ChatTurnExecutionDeps,
  overrides: ChatTurnSubmissionOverrides | undefined,
): {
  readonly effectiveWorkspace: WorkspaceRecord | null;
  readonly parentIsUnscopedRecent: boolean;
  readonly workspaceId: WorkspaceRecord['workspaceId'] | null;
  readonly workspaceName: string;
} {
  const effectiveWorkspace =
    overrides?.targetWorkspace !== undefined ? overrides.targetWorkspace : deps.activeWorkspace;
  const workspaceIdSet = new Set(deps.workspaces.map((w) => w.workspaceId));
  const parentSession =
    overrides?.parentThreadId !== undefined
      ? (deps.discussionSessions.find((s) => s.sessionId === overrides.parentThreadId) ?? null)
      : null;
  const parentIsUnscopedRecent =
    parentSession !== null &&
    parentSession.workspaceId === null &&
    !deps.workspaces.some((w) => discussionBelongsToWorkspace(parentSession, w, workspaceIdSet));
  return {
    effectiveWorkspace,
    parentIsUnscopedRecent,
    workspaceId: parentIsUnscopedRecent ? null : (effectiveWorkspace?.workspaceId ?? null),
    workspaceName: effectiveWorkspace?.displayName ?? '',
  };
}

function prepareSubmissionContext(
  deps: ChatTurnExecutionDeps,
  trimmed: string,
  submission: ChatTurnSubmission,
  overrides: ChatTurnSubmissionOverrides | undefined,
): PreparedSubmissionContext | null {
  const attachedCopy = [...(overrides?.equippedSkillIds ?? deps.equippedSkillIds)];
  const content = trimmed.length > 0 ? trimmed : attachedCopy.map((id) => '$' + id).join(' ');
  const replacedDraft =
    overrides?.replacesDagRunId !== undefined
      ? (deps.draftThreads.find((d) => d.dagRunId === overrides.replacesDagRunId) ?? null)
      : null;
  const { reusableTurn, promotedDraft } = resolveChatSubmissionDraft({
    submissionKind: submission.kind,
    forceNewThread: overrides?.forceNewThread === true,
    centerView: deps.centerView,
    replacedDraft,
    activeDraftTurn: deps.activeDraftTurn,
    resolvedActiveThread: deps.resolvedActiveThread,
    activeThreadSummary: deps.activeThreadSummary,
    consoleItemMetaByKey: deps.consoleItemMetaByKeyRef.current,
    fallbackWorkspaceId: deps.activeWorkspace?.workspaceId ?? null,
  });
  const priorThreadDraft = reusableTurn ?? promotedDraft;
  const existingThreadIds = new Set(deps.draftThreads.map((d) => d.threadId));
  const threadId =
    priorThreadDraft?.threadId ??
    resolveUniqueThreadId(currentTimeMs(), existingThreadIds, deps.submissionRegistry);
  const controller = deps.submissionRegistry.begin({
    threadId,
    mode: submission.kind === 'chat' ? 'chat' : submission.mode,
  });
  if (controller === null) return null;

  const { selectedMode, runExclusions, selection } = resolveSubmissionModelConfig(
    deps,
    submission,
    overrides,
  );
  const { effectiveWorkspace, parentIsUnscopedRecent, workspaceId, workspaceName } =
    resolveSubmissionWorkspaceScope(deps, overrides);
  const resolvedTitle = overrides?.preferredTitle ?? content.slice(0, 48);
  const modeLabel = submission.kind === 'native' ? submission.mode.toUpperCase() : null;
  const userMessage: ChatTurnMessageView = {
    id: 'user-' + String(currentTimeMs()),
    role: 'user',
    content,
    modelLabel: selection.modelId,
    effectLabel: selection.effect,
    fastMode: selection.fastMode,
    attachedSkillIds: attachedCopy,
    createdAtMs: currentTimeMs(),
    ...(modeLabel === null
      ? {}
      : { executionModeBadge: deps.t('chat.preparingBadge', { mode: modeLabel }) }),
  };

  deps.setDraftThreads((previous) =>
    applySubmittedUserMessageToDrafts({
      previous,
      reusableTurn,
      promotedDraft,
      threadId,
      workspaceId,
      resolvedTitle,
      content,
      attachedSkillIds: attachedCopy,
      userMessage,
      parentThreadId: overrides?.parentThreadId,
      executionMode: submission.kind === 'native' ? submission.mode : undefined,
    }),
  );

  return {
    threadId,
    controller,
    content,
    attachedCopy,
    selectedMode,
    runExclusions,
    selection,
    effectiveWorkspace,
    parentIsUnscopedRecent,
    workspaceId,
    workspaceName,
    resolvedTitle,
    modeLabel,
    priorThreadDraft,
    userMessage,
  };
}

function applySubmissionInitialUiState(
  deps: ChatTurnExecutionDeps,
  threadId: string,
  submission: ChatTurnSubmission,
): void {
  deps.activeThreadIdRef.current = threadId;
  deps.centerViewRef.current = 'thread';
  deps.setActiveThreadId(threadId);
  deps.composerBridgeRef.current?.setText('');
  deps.setEquippedSkillIds([]);
  deps.setCenterView('thread');

  if (submission.kind !== 'native') {
    deps.setSelectedNodeId(null);
    deps.setSelectedSnapshotId(null);
    deps.setDagStudioOpen(false);
    return;
  }
  deps.setDagStudioOpen(true);
  deps.setWorkspacePaneOpen(false);
  deps.setSelectedNodeId(null);
  deps.setSelectedSnapshotId(null);
}

function createMessageWriters(
  deps: ChatTurnExecutionDeps,
  ctx: PreparedSubmissionContext,
): MessageWriters {
  let nativeCard: ChatOrchestrationCardView | undefined;
  const updateMessages: MessageWriters['updateMessages'] = (transform, awaitingReply) => {
    deps.setDraftThreads((previous) =>
      previous.map((draft) =>
        draft.threadId === ctx.threadId
          ? { ...draft, messages: transform(draft.messages ?? []), awaitingReply }
          : draft,
      ),
    );
  };
  const appendAssistant = (message: ChatTurnMessageView): void => {
    updateMessages((messages) => [...messages, message], true);
  };
  const setNativeCard = (next: ChatOrchestrationCardView): void => {
    nativeCard = next;
    updateMessages(
      (messages) =>
        messages.map((message) =>
          message.id === ctx.userMessage.id && message.orchestrationCard?.state !== 'ABORTED'
            ? { ...message, orchestrationCard: next, executionModeBadge: ctx.modeLabel ?? undefined }
            : message,
        ),
      true,
    );
  };
  const appendResponse = (
    response: Awaited<ReturnType<GatewayClient['sendConsoleChat']>>,
  ): void => {
    appendAssistant({
      id: response.turnId,
      role: 'assistant',
      content: response.reply,
      modelLabel: response.modelId,
      effectLabel: response.effect,
      fastMode: response.fastMode,
      latencyMs: response.latencyMs,
      createdAtMs: response.createdAtMs,
      executionStatus: response.executionStatus,
      executionErrorCode: response.errorCode ?? undefined,
      reasoningSummary: response.reasoningSummary ?? undefined,
      executionEvents: response.events.map((event) => ({
        sequence: event.sequence,
        label: [event.eventType, event.itemType].filter((value) => value !== null).join(' · '),
        status: event.status,
      })),
      ...(response.mcpReceipt !== null ? { mcpReceipt: response.mcpReceipt } : {}),
    });
  };
  return {
    updateMessages,
    appendAssistant,
    setNativeCard,
    getNativeCard: () => nativeCard,
    appendResponse,
  };
}

function handleSubmissionError(params: {
  readonly deps: ChatTurnExecutionDeps;
  readonly ctx: PreparedSubmissionContext;
  readonly submission: ChatTurnSubmission;
  readonly writers: MessageWriters;
  readonly tracking: NativeTrackingState;
  readonly error: unknown;
}): void {
  const { deps, ctx, submission, writers, tracking, error } = params;
  if (isAbortError(error, ctx.controller.signal)) return;

  const reason = error instanceof Error ? error.message : deps.t('errors.unknownGateway');
  const notDispatched = submission.kind === 'native' && !tracking.nativeAttempted;
  const cliUnavailable = isCliAvailabilityError(error, reason);
  if (notDispatched) {
    if (deps.activeThreadIdRef.current === ctx.threadId) {
      deps.setDagStudioOpen(false);
    }
    writers.updateMessages(
      (messages) =>
        messages.map((message) =>
          message.id === ctx.userMessage.id
            ? { ...message, executionModeBadge: (ctx.modeLabel ?? '') + ' · OFFLINE / NOT DISPATCHED' }
            : message,
        ),
      true,
    );
  }
  const currentCard = writers.getNativeCard();
  if (currentCard !== undefined) {
    writers.setNativeCard({ ...currentCard, state: 'UNKNOWN' });
  }
  const errorStatus: ChatTurnMessageView['executionStatus'] = cliUnavailable
    ? 'unavailable'
    : notDispatched
      ? 'failed'
      : 'unknown';
  const errorStatusLabel = cliUnavailable
    ? 'CLI UNAVAILABLE'
    : submission.kind === 'native'
      ? deps.t('chat.dagRunError')
      : deps.t('chat.runRequestError');
  writers.appendAssistant({
    id: 'execution-status-' + globalThis.crypto.randomUUID(),
    role: 'assistant',
    content: reason,
    executionStatus: errorStatus,
    executionStatusLabel: errorStatusLabel,
    modelLabel: ctx.selection.modelId,
    effectLabel: ctx.selection.effect,
    createdAtMs: currentTimeMs(),
  });
  if (submission.kind === 'native') {
    notifyExecutionOutcome({
      disposition: 'FAILED',
      title: ctx.resolvedTitle,
      targetThreadId: ctx.threadId,
      runId: writers.getNativeCard()?.runId ?? null,
    });
  }
}

export async function executeChatTurnSubmission(
  deps: ChatTurnExecutionDeps,
  trimmed: string,
  submission: ChatTurnSubmission = { kind: 'chat' },
  overrides?: ChatTurnSubmissionOverrides,
): Promise<void> {
  const ctx = prepareSubmissionContext(deps, trimmed, submission, overrides);
  if (ctx === null) return;

  applySubmissionInitialUiState(deps, ctx.threadId, submission);
  const writers = createMessageWriters(deps, ctx);
  const tracking: NativeTrackingState = {
    nativeAttempted: false,
    observedDisposition: null,
    settledStateSeen: false,
  };

  try {
    if (submission.kind === 'chat') {
      const chatStartedAtMs = currentTimeMs();
      const outgoingMessage = buildInThreadDagFollowupMessage({
        userContent: ctx.content,
        priorDraft: ctx.priorThreadDraft,
      });
      const activeWorkspaceHostPath = resolveWorkspaceHostPath(ctx.effectiveWorkspace);
      const response = await dispatchConsoleChatWithLiveStatus({
        client: deps.client,
        request: {
          threadId: ctx.threadId,
          workspaceId: ctx.workspaceId,
          workspaceName: ctx.workspaceName,
          ...(activeWorkspaceHostPath !== null ? { workspacePath: activeWorkspaceHostPath } : {}),
          modelId: ctx.selection.modelId,
          provider: ctx.selection.provider,
          effect: ctx.selection.effect,
          fastMode: ctx.selection.fastMode,
          attachedSkills: ctx.attachedCopy,
          approvalMode: toConsoleChatWireApprovalMode(overrides?.approvalMode, deps.approvalMode),
          message: outgoingMessage,
          ...(overrides?.imagePaths !== undefined && overrides.imagePaths.length > 0
            ? { imagePaths: overrides.imagePaths }
            : {}),
        },
        signal: ctx.controller.signal,
        updateLiveChatStatus: (tid, updater) => {
          deps.submissionRegistry.updateLiveChatStatus(tid, updater);
        },
      });
      if (response.threadId !== ctx.threadId) throw new Error(deps.t('errors.threadMismatch'));
      writers.appendResponse(response);
      notifyChatReplyIfLongOrUnfocused({
        title: ctx.priorThreadDraft?.title ?? ctx.resolvedTitle,
        targetThreadId: ctx.threadId,
        turnId: response.turnId,
        elapsedMs: currentTimeMs() - chatStartedAtMs,
      });
    } else {
      await runNativeOrchestrationSubmission({
        deps,
        ctx,
        trimmed,
        submission,
        overrides,
        writers,
        tracking,
      });
    }
  } catch (error: unknown) {
    handleSubmissionError({ deps, ctx, submission, writers, tracking, error });
  } finally {
    const released = deps.submissionRegistry.complete(ctx.threadId, ctx.controller);
    if (released || !deps.submissionRegistry.isThreadSubmitting(ctx.threadId)) {
      writers.updateMessages((messages) => messages, false);
    }
  }
}
