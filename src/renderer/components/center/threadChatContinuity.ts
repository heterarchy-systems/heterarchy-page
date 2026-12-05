import type { ConsoleItemMeta } from '../../api/types';
import type { ActiveThreadView, ChatTurnMessageView, ThreadSummary } from '../types/uiModels';
import { canReuseActiveDraftTurn } from './chatThreadIsolation';
import type { DraftThreadTurn } from './scheduledNavigation';

const MAX_CONTEXT_HANDOFF_CHARS = 7_500;

function resolvePromotedExecutionMode(
  summaryMode: 'dag' | 'swarm' | undefined,
  swarmMeta: ConsoleItemMeta | undefined,
  threadMeta: ConsoleItemMeta | undefined,
): 'dag' | 'swarm' | undefined {
  if (summaryMode !== undefined) {
    return summaryMode;
  }
  const metaMode = swarmMeta?.execution_mode ?? threadMeta?.execution_mode;
  return metaMode === 'dag' || metaMode === 'swarm' ? metaMode : undefined;
}

function resolvePromotedParentThreadId(
  summaryParent: string | undefined,
  threadMeta: ConsoleItemMeta | undefined,
  swarmMeta: ConsoleItemMeta | undefined,
): string | undefined {
  const candidate = summaryParent ?? threadMeta?.parent_item_id ?? swarmMeta?.parent_item_id;
  return candidate ?? undefined;
}

function resolvePromotedMessages(
  threadId: string,
  resolvedActiveThread: ActiveThreadView,
): readonly ChatTurnMessageView[] {
  const existing = resolvedActiveThread.messages;
  if (existing !== undefined && existing.length > 0) {
    return existing;
  }
  return [
    {
      id: `promoted-user-${threadId}`,
      role: 'user',
      content: resolvedActiveThread.promptText,
    },
  ];
}

export function promoteResolvedThreadToDraftTurn(params: {
  readonly resolvedActiveThread: ActiveThreadView;
  readonly activeThreadSummary: ThreadSummary | null;
  readonly consoleItemMetaByKey: ReadonlyMap<string, ConsoleItemMeta>;
  readonly fallbackWorkspaceId: string | null;
}): DraftThreadTurn {
  const { resolvedActiveThread, activeThreadSummary, consoleItemMetaByKey, fallbackWorkspaceId } =
    params;
  const threadId = activeThreadSummary?.id ?? resolvedActiveThread.threadId;
  const swarmRunId =
    activeThreadSummary?.swarmRunId ??
    (threadId.startsWith('exec-') ? threadId.slice('exec-'.length) : null);
  const threadMeta = consoleItemMetaByKey.get(`thread:${threadId}`);
  const swarmMeta =
    swarmRunId !== null ? consoleItemMetaByKey.get(`swarm:${swarmRunId}`) : undefined;
  const parentThreadId = resolvePromotedParentThreadId(
    activeThreadSummary?.parentThreadId,
    threadMeta,
    swarmMeta,
  );
  const executionMode = resolvePromotedExecutionMode(
    activeThreadSummary?.executionMode,
    swarmMeta,
    threadMeta,
  );
  const summaryWs = activeThreadSummary?.workspaceId;
  const workspaceId = summaryWs !== undefined && summaryWs.length > 0 ? summaryWs : fallbackWorkspaceId;

  return {
    threadId,
    workspaceId,
    title: activeThreadSummary?.title ?? resolvedActiveThread.title,
    promptText: resolvedActiveThread.promptText,
    attachedSkillIds: resolvedActiveThread.attachedSkillIds,
    assistantIntro: resolvedActiveThread.assistantIntro,
    microActions: resolvedActiveThread.microActions,
    messages: resolvePromotedMessages(threadId, resolvedActiveThread),
    awaitingReply: false,
    ...(parentThreadId !== undefined ? { parentThreadId } : {}),
    ...(executionMode !== undefined ? { executionMode } : {}),
    ...(activeThreadSummary?.favorite === true ? { favorite: true } : {}),
    swarmRunId,
    goalId: activeThreadSummary?.goalId ?? null,
  };
}

function clampContextSnippet(text: string, maxChars: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) {
    return trimmed;
  }
  return `${trimmed.slice(0, maxChars - 1).trimEnd()}…`;
}

/**
 * When sending the first `일반 대화` follow-up inside a Swarm/DAG execution thread,
 * prepends a bounded summary of the prior Swarm/DAG prompt and latest Coordinator/Verifier
 * result so Gateway's stateless console_chat has full context without altering the user bubble.
 */
export function buildInThreadSwarmFollowupMessage(params: {
  readonly userContent: string;
  readonly priorDraft: DraftThreadTurn | null;
}): string {
  const { userContent, priorDraft } = params;
  if (priorDraft === null) {
    return userContent;
  }
  const isExecutionThread =
    priorDraft.executionMode !== undefined ||
    (priorDraft.swarmRunId !== undefined && priorDraft.swarmRunId !== null);
  if (!isExecutionThread) {
    return userContent;
  }
  const priorMessages = priorDraft.messages ?? [];
  // If a plain console_chat assistant reply already exists (no speakerLabel/orchestration),
  // Gateway already holds the thread's chat history.
  const hasPriorConsoleChatReply = priorMessages.some(
    (msg) =>
      msg.role === 'assistant' &&
      msg.orchestrationCard === undefined &&
      msg.speakerLabel === undefined &&
      msg.executionStatus !== 'failed' &&
      msg.executionStatus !== 'unavailable' &&
      msg.executionStatus !== 'unknown',
  );
  if (hasPriorConsoleChatReply) {
    return userContent;
  }

  const latestReport = [...priorMessages]
    .reverse()
    .find((msg) => msg.role === 'assistant' && msg.content.trim().length > 0);
  const originalPrompt = clampContextSnippet(priorDraft.promptText, 1_500);
  const reportSnippet =
    latestReport !== undefined ? clampContextSnippet(latestReport.content, 5_000) : '';

  const contextParts: string[] = ['[이전 Swarm/DAG 실행 결과 컨텍스트]'];
  if (originalPrompt.length > 0) {
    contextParts.push(`원래 지시:\n${originalPrompt}`);
  }
  if (reportSnippet.length > 0) {
    const label = latestReport?.speakerLabel ?? 'Coordinator/Verifier 요약';
    contextParts.push(`최근 결과 (${label}):\n${reportSnippet}`);
  }
  const boundedContext = clampContextSnippet(
    contextParts.join('\n\n'),
    MAX_CONTEXT_HANDOFF_CHARS,
  );
  return `${boundedContext}\n\n[사용자 후속 질문]\n${userContent}`;
}

export function resolveChatSubmissionDraft(params: {
  readonly submissionKind: 'chat' | 'native';
  readonly forceNewThread: boolean;
  readonly centerView: string;
  readonly replacedDraft: DraftThreadTurn | null;
  readonly activeDraftTurn: DraftThreadTurn | null;
  readonly resolvedActiveThread: ActiveThreadView | null;
  readonly activeThreadSummary: ThreadSummary | null;
  readonly consoleItemMetaByKey: ReadonlyMap<string, ConsoleItemMeta>;
  readonly fallbackWorkspaceId: string | null;
}): {
  readonly reusableTurn: DraftThreadTurn | null;
  readonly promotedDraft: DraftThreadTurn | null;
} {
  const reusableTurn =
    params.replacedDraft ??
    canReuseActiveDraftTurn({
      submissionKind: params.submissionKind,
      forceNewThread: params.forceNewThread,
      centerView: params.centerView,
      activeDraftTurn: params.activeDraftTurn,
    });
  if (reusableTurn !== null) {
    return { reusableTurn, promotedDraft: null };
  }
  if (
    params.submissionKind === 'chat' &&
    !params.forceNewThread &&
    params.centerView === 'thread' &&
    params.resolvedActiveThread !== null
  ) {
    const promotedDraft = promoteResolvedThreadToDraftTurn({
      resolvedActiveThread: params.resolvedActiveThread,
      activeThreadSummary: params.activeThreadSummary,
      consoleItemMetaByKey: params.consoleItemMetaByKey,
      fallbackWorkspaceId: params.fallbackWorkspaceId,
    });
    return { reusableTurn: null, promotedDraft };
  }
  return { reusableTurn: null, promotedDraft: null };
}

export function applySubmittedUserMessageToDrafts(params: {
  readonly previous: readonly DraftThreadTurn[];
  readonly reusableTurn: DraftThreadTurn | null;
  readonly promotedDraft: DraftThreadTurn | null;
  readonly threadId: string;
  readonly workspaceId: string | null;
  readonly resolvedTitle: string;
  readonly content: string;
  readonly attachedSkillIds: readonly string[];
  readonly userMessage: ChatTurnMessageView;
  readonly parentThreadId?: string | undefined;
  readonly executionMode?: 'dag' | 'swarm' | undefined;
}): readonly DraftThreadTurn[] {
  const { previous, reusableTurn, promotedDraft, threadId, userMessage } = params;
  if (reusableTurn !== null) {
    return previous.map((draft) =>
      draft.threadId === threadId
        ? { ...draft, messages: [...(draft.messages ?? []), userMessage], awaitingReply: true }
        : draft,
    );
  }
  if (promotedDraft !== null) {
    const nextPromoted: DraftThreadTurn = {
      ...promotedDraft,
      messages: [...(promotedDraft.messages ?? []), userMessage],
      awaitingReply: true,
    };
    const filtered = previous.filter((draft) => draft.threadId !== nextPromoted.threadId);
    return [nextPromoted, ...filtered];
  }
  const freshDraft: DraftThreadTurn = {
    threadId,
    workspaceId: params.workspaceId,
    title: params.resolvedTitle,
    promptText: params.content,
    attachedSkillIds: params.attachedSkillIds,
    assistantIntro: '',
    microActions: [],
    messages: [userMessage],
    awaitingReply: true,
    ...(params.parentThreadId !== undefined ? { parentThreadId: params.parentThreadId } : {}),
    ...(params.executionMode !== undefined ? { executionMode: params.executionMode } : {}),
    swarmRunId: null,
    goalId: null,
  };
  return [freshDraft, ...previous];
}
