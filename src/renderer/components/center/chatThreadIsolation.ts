import type { GatewayClient } from '../../api/gatewayClient';
import type {
  ConsoleChatLiveEvent,
  ConsoleChatRequest,
  ConsoleChatResponse,
  McpLiveCallEntry,
  MountedMcpReceiptItem,
} from '../../api/types';
import type { StreamBufferEntry } from '../../stores/streamBufferStore';
import type {
  ActiveThreadView,
  ChatLiveStatusView,
  DagNodeView,
  DagRunView,
  DagStateView,
  StreamDisplayState,
  ThreadInlineProgress,
} from '../types/uiModels';
import type { DraftThreadTurn } from './scheduledNavigation';

export interface ChatLiveStatusState {
  readonly threadId: string;
  readonly view: ChatLiveStatusView;
}

export function isNativeExecutionDraftTurn(draft: DraftThreadTurn): boolean {
  const hasMode = draft.executionMode === 'dag';
  const hasRunId = draft.dagRunId !== undefined && draft.dagRunId !== null;
  const hasGoalId = draft.goalId !== undefined && draft.goalId !== null;
  return hasMode || hasRunId || hasGoalId;
}

export function canReuseActiveDraftTurn(params: {
  readonly submissionKind: 'chat' | 'native';
  readonly forceNewThread: boolean;
  readonly centerView: string;
  readonly activeDraftTurn: DraftThreadTurn | null;
}): DraftThreadTurn | null {
  const { submissionKind, forceNewThread, centerView, activeDraftTurn } = params;
  if (
    forceNewThread ||
    activeDraftTurn === null ||
    activeDraftTurn.messages === undefined ||
    centerView !== 'thread'
  ) {
    return null;
  }
  if (submissionKind === 'chat') {
    return activeDraftTurn;
  }
  const isNative = isNativeExecutionDraftTurn(activeDraftTurn);
  return isNative ? activeDraftTurn : null;
}

export function createIdleThreadStream(streamKey: string): StreamDisplayState {
  return {
    streamKey,
    snapshotId: null,
    text: '',
    offset: 0,
    isCompleted: false,
    isStreaming: false,
    statusLabel: 'IDLE',
    errorMessage: null,
  };
}

function hydrateDraftMessages(
  messages: DraftThreadTurn['messages'],
  streamEntries: ReadonlyMap<string, StreamBufferEntry>,
): DraftThreadTurn['messages'] {
  return messages?.map((message) => {
    const card = message.orchestrationCard;
    if (card === undefined) {
      return message;
    }
    return {
      ...message,
      orchestrationCard: {
        ...card,
        agents: card.agents.map((agent) => {
          const entry =
            agent.snapshotId === undefined ? undefined : streamEntries.get(agent.snapshotId);
          if (entry === undefined) {
            return agent;
          }
          return {
            ...agent,
            output: entry.text,
            ...(entry.errorMessage === null ? {} : { detail: entry.errorMessage }),
          };
        }),
      },
    };
  });
}

function bufferMatchesDraftCards(
  draft: DraftThreadTurn,
  entry: StreamBufferEntry | undefined,
): boolean {
  if (entry === undefined || draft.messages === undefined) {
    return false;
  }
  return draft.messages.some(
    (msg) =>
      msg.orchestrationCard?.agents.some((agent) => agent.snapshotId === entry.snapshotId) === true,
  );
}

function buildMatchedInlineProgress(
  dagState: DagStateView,
  dagRun: DagRunView | null,
  matchesForgeDag: boolean,
  matchesDagRun: boolean,
  latestCardState: 'NEEDS_DECISION' | 'HOLD' | undefined,
): ThreadInlineProgress | null {
  if (!matchesForgeDag || dagState.kind !== 'found') {
    return null;
  }
  const matchedDagRun = matchesDagRun ? dagRun : null;
  const rawState = matchedDagRun?.state ?? null;
  const resolvedRunState: ThreadInlineProgress['runState'] =
    rawState === 'SETTLED' || rawState === 'CANDIDATE_READY' || rawState === 'HUMAN_REVIEW'
      ? rawState
      : (latestCardState ?? rawState);
  return {
    completedSteps: dagState.nodes.filter((n) => n.lifecycle === 'completed').length,
    totalSteps: dagState.nodes.length,
    activeWorkers: matchedDagRun?.members.filter((m) => m.memberState === 'WORKING').length ?? 0,
    activeVerifiers: matchedDagRun?.members.filter((m) => m.roleKind === 'VERIFIER').length ?? 0,
    runState: resolvedRunState,
  };
}

function extractLatestDraftCardDisposition(
  messages: DraftThreadTurn['messages'],
): 'NEEDS_DECISION' | 'HOLD' | undefined {
  if (messages === undefined) {
    return undefined;
  }
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const state = messages[i]?.orchestrationCard?.state;
    if (state === 'NEEDS_DECISION' || state === 'HOLD') {
      return state;
    }
    if (state !== undefined) {
      return undefined;
    }
  }
  return undefined;
}

export function resolveActiveDraftThreadView(params: {
  readonly draft: DraftThreadTurn;
  readonly streamEntries: ReadonlyMap<string, StreamBufferEntry>;
  readonly activeBufferEntry: StreamBufferEntry | undefined;
  readonly selectedDagNode: DagNodeView | null;
  readonly dagState: DagStateView;
  readonly dagRun: DagRunView | null;
  readonly liveChatStatus: ChatLiveStatusState | null;
  readonly mapBufferToDisplay: (
    streamKey: string,
    entry: StreamBufferEntry | undefined,
    fallbackText: string,
    isNodeCompleted: boolean,
  ) => StreamDisplayState;
}): ActiveThreadView {
  const { draft, streamEntries, activeBufferEntry, selectedDagNode, dagState, dagRun } = params;
  const messages = hydrateDraftMessages(draft.messages, streamEntries);
  const matchedLive =
    params.liveChatStatus !== null && params.liveChatStatus.threadId === draft.threadId
      ? params.liveChatStatus.view
      : null;

  if (!isNativeExecutionDraftTurn(draft)) {
    return {
      threadId: draft.threadId,
      title: draft.title,
      promptText: draft.promptText,
      attachedSkillIds: draft.attachedSkillIds,
      assistantIntro: draft.assistantIntro,
      microActions: draft.microActions,
      messages,
      awaitingReply: draft.awaitingReply,
      liveChatStatus: matchedLive,
      stream: createIdleThreadStream(draft.threadId),
      inlineProgress: null,
    };
  }

  const matchesForgeDag =
    draft.goalId !== undefined &&
    draft.goalId !== null &&
    dagState.kind === 'found' &&
    dagState.goalId === draft.goalId;
  const matchesDagRun =
    draft.dagRunId !== undefined &&
    draft.dagRunId !== null &&
    dagRun?.dagRunId === draft.dagRunId;
  const allowBuffer =
    matchesForgeDag || matchesDagRun || bufferMatchesDraftCards(draft, activeBufferEntry);
  const streamKey =
    matchesForgeDag && selectedDagNode !== null ? selectedDagNode.nodeId : draft.threadId;
  const latestCardState = extractLatestDraftCardDisposition(messages);
  const stream = allowBuffer
    ? params.mapBufferToDisplay(
        streamKey,
        activeBufferEntry,
        '',
        matchesForgeDag && selectedDagNode?.lifecycle === 'completed',
      )
    : createIdleThreadStream(draft.threadId);

  return {
    threadId: draft.threadId,
    title: draft.title,
    promptText: draft.promptText,
    attachedSkillIds: draft.attachedSkillIds,
    assistantIntro: draft.assistantIntro,
    microActions: draft.microActions,
    messages,
    awaitingReply: draft.awaitingReply,
    liveChatStatus: matchedLive,
    stream,
    inlineProgress: buildMatchedInlineProgress(
      dagState,
      dagRun,
      matchesForgeDag,
      matchesDagRun,
      latestCardState,
    ),
  };
}

function toLiveMcpCall(event: ConsoleChatLiveEvent): McpLiveCallEntry {
  return {
    sequence: event.sequence,
    eventType: event.eventType,
    itemType: event.itemType,
    status: event.status,
    actionLabel: event.actionLabel,
    detail: event.detail,
  };
}

function mergeStartedMcpServers(
  prev: ChatLiveStatusView | null,
  mountedMcpServers: readonly MountedMcpReceiptItem[],
): ChatLiveStatusView | null {
  if (mountedMcpServers.length === 0) {
    return prev;
  }
  return {
    actionLabel: prev?.actionLabel ?? '',
    detail: prev?.detail ?? null,
    textPreview: prev?.textPreview ?? null,
    mountedMcpServers,
    ...(prev?.liveMcpCalls !== undefined ? { liveMcpCalls: prev.liveMcpCalls } : {}),
  };
}

function mergeLiveChatEvent(
  prev: ChatLiveStatusView | null,
  event: ConsoleChatLiveEvent,
): ChatLiveStatusView {
  const previousPreview = prev?.textPreview ?? null;
  const incomingPreview =
    event.textPreview !== null && event.textPreview.trim().length > 0
      ? event.textPreview
      : previousPreview;
  const nextCalls =
    event.eventType === 'mcp_bridge'
      ? [...(prev?.liveMcpCalls ?? []), toLiveMcpCall(event)]
      : prev?.liveMcpCalls;
  return {
    actionLabel: event.actionLabel,
    detail: event.detail,
    textPreview: incomingPreview,
    ...(prev?.mountedMcpServers !== undefined && prev.mountedMcpServers.length > 0
      ? { mountedMcpServers: prev.mountedMcpServers }
      : {}),
    ...(nextCalls !== undefined && nextCalls.length > 0 ? { liveMcpCalls: nextCalls } : {}),
  };
}

export async function dispatchConsoleChatWithLiveStatus(params: {
  readonly client: GatewayClient;
  readonly request: ConsoleChatRequest;
  readonly signal: AbortSignal;
  readonly updateLiveChatStatus: (
    threadId: string,
    updater: (prev: ChatLiveStatusView | null) => ChatLiveStatusView | null,
  ) => void;
}): Promise<ConsoleChatResponse> {
  const { client, request, signal, updateLiveChatStatus } = params;
  const threadId = request.threadId;
  updateLiveChatStatus(threadId, () => null);
  try {
    return await client.sendConsoleChatStream(
      request,
      (event) => {
        if (!signal.aborted) {
          updateLiveChatStatus(threadId, (prev) => mergeLiveChatEvent(prev, event));
        }
      },
      signal,
      (started) => {
        if (!signal.aborted && started.mountedMcpServers.length > 0) {
          updateLiveChatStatus(threadId, (prev) =>
            mergeStartedMcpServers(prev, started.mountedMcpServers),
          );
        }
      },
    );
  } finally {
    updateLiveChatStatus(threadId, () => null);
  }
}
