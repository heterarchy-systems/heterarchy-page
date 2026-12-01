import type { GatewayClient } from '../../api/gatewayClient';
import type {
  ConsoleChatLiveEvent,
  ConsoleChatRequest,
  ConsoleChatResponse,
} from '../../api/types';
import type { StreamBufferEntry } from '../../stores/streamBufferStore';
import type {
  ActiveThreadView,
  ChatLiveStatusView,
  DagNodeView,
  DagStateView,
  StreamDisplayState,
  SwarmRunView,
  ThreadInlineProgress,
} from '../types/uiModels';
import type { DraftThreadTurn } from './scheduledNavigation';

export interface ChatLiveStatusState {
  readonly threadId: string;
  readonly view: ChatLiveStatusView;
}

export function isNativeExecutionDraftTurn(draft: DraftThreadTurn): boolean {
  const hasMode = draft.executionMode === 'dag' || draft.executionMode === 'swarm';
  const hasRunId = draft.swarmRunId !== undefined && draft.swarmRunId !== null;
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
  const isNative = isNativeExecutionDraftTurn(activeDraftTurn);
  if (submissionKind === 'chat') {
    return isNative ? null : activeDraftTurn;
  }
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
  swarmRun: SwarmRunView | null,
  matchesDag: boolean,
  matchesSwarm: boolean,
): ThreadInlineProgress | null {
  if (!matchesDag || dagState.kind !== 'found') {
    return null;
  }
  const matchedSwarm = matchesSwarm ? swarmRun : null;
  return {
    completedSteps: dagState.nodes.filter((n) => n.lifecycle === 'completed').length,
    totalSteps: dagState.nodes.length,
    activeWorkers: matchedSwarm?.members.filter((m) => m.memberState === 'WORKING').length ?? 0,
    activeVerifiers: matchedSwarm?.members.filter((m) => m.roleKind === 'VERIFIER').length ?? 0,
    swarmState: matchedSwarm?.state ?? null,
  };
}

export function resolveActiveDraftThreadView(params: {
  readonly draft: DraftThreadTurn;
  readonly streamEntries: ReadonlyMap<string, StreamBufferEntry>;
  readonly activeBufferEntry: StreamBufferEntry | undefined;
  readonly selectedDagNode: DagNodeView | null;
  readonly dagState: DagStateView;
  readonly swarmRun: SwarmRunView | null;
  readonly liveChatStatus: ChatLiveStatusState | null;
  readonly mapBufferToDisplay: (
    streamKey: string,
    entry: StreamBufferEntry | undefined,
    fallbackText: string,
    isNodeCompleted: boolean,
  ) => StreamDisplayState;
}): ActiveThreadView {
  const { draft, streamEntries, activeBufferEntry, selectedDagNode, dagState, swarmRun } = params;
  const messages = hydrateDraftMessages(draft.messages, streamEntries);

  if (!isNativeExecutionDraftTurn(draft)) {
    const matchedLive =
      params.liveChatStatus !== null && params.liveChatStatus.threadId === draft.threadId
        ? params.liveChatStatus.view
        : null;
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

  const matchesDag =
    draft.goalId !== undefined &&
    draft.goalId !== null &&
    dagState.kind === 'found' &&
    dagState.goalId === draft.goalId;
  const matchesSwarm =
    draft.swarmRunId !== undefined &&
    draft.swarmRunId !== null &&
    swarmRun?.swarmRunId === draft.swarmRunId;
  const allowBuffer =
    matchesDag || matchesSwarm || bufferMatchesDraftCards(draft, activeBufferEntry);
  const streamKey = matchesDag && selectedDagNode !== null ? selectedDagNode.nodeId : draft.threadId;

  return {
    threadId: draft.threadId,
    title: draft.title,
    promptText: draft.promptText,
    attachedSkillIds: draft.attachedSkillIds,
    assistantIntro: draft.assistantIntro,
    microActions: draft.microActions,
    messages,
    awaitingReply: draft.awaitingReply,
    stream: allowBuffer
      ? params.mapBufferToDisplay(
          streamKey,
          activeBufferEntry,
          '',
          matchesDag && selectedDagNode?.lifecycle === 'completed',
        )
      : createIdleThreadStream(draft.threadId),
    inlineProgress: buildMatchedInlineProgress(dagState, swarmRun, matchesDag, matchesSwarm),
  };
}

function mergeLiveChatEvent(
  prev: ChatLiveStatusState | null,
  threadId: string,
  event: ConsoleChatLiveEvent,
): ChatLiveStatusState {
  const previousPreview = prev !== null && prev.threadId === threadId ? prev.view.textPreview : null;
  const incomingPreview =
    event.textPreview !== null && event.textPreview.trim().length > 0
      ? event.textPreview
      : previousPreview;
  return {
    threadId,
    view: {
      actionLabel: event.actionLabel,
      detail: event.detail,
      textPreview: incomingPreview,
    },
  };
}

export async function dispatchConsoleChatWithLiveStatus(params: {
  readonly client: GatewayClient;
  readonly request: ConsoleChatRequest;
  readonly signal: AbortSignal;
  readonly setLiveChatStatus: (
    updater: (prev: ChatLiveStatusState | null) => ChatLiveStatusState | null,
  ) => void;
}): Promise<ConsoleChatResponse> {
  const { client, request, signal, setLiveChatStatus } = params;
  const threadId = request.threadId;
  setLiveChatStatus(() => null);
  try {
    if (typeof client.sendConsoleChatStream === 'function') {
      return await client.sendConsoleChatStream(
        request,
        (event) => {
          if (!signal.aborted) {
            setLiveChatStatus((prev) => mergeLiveChatEvent(prev, threadId, event));
          }
        },
        signal,
      );
    }
    return await client.sendConsoleChat(request, signal);
  } finally {
    setLiveChatStatus((prev) => (prev?.threadId === threadId ? null : prev));
  }
}
