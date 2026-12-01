import type { GatewayClient } from '../../api/gatewayClient';
import type {
  ForgeWorkspaceScope,
  ScheduledJobItem,
  ScheduledOccurrence,
  ScheduledOccurrenceStatus,
} from '../../api/types';
import type { ChatTurnMessageView, ThreadMicroAction, ThreadSummary } from '../types/uiModels';
import type { RailDestination } from '../rail/LeftIconRail';

export function scheduledSidebarChrome(
  view: RailDestination,
  sidebarOpen: boolean,
  onToggleSidebar: () => void,
): { readonly sidebarOpen: boolean; readonly onToggleSidebar: (() => void) | undefined } {
  return view === 'scheduled'
    ? { sidebarOpen: false, onToggleSidebar: undefined }
    : { sidebarOpen, onToggleSidebar };
}

export interface DraftThreadTurn {
  readonly threadId: string;
  readonly workspaceId: string | null;
  readonly title: string;
  readonly promptText: string;
  readonly attachedSkillIds: readonly string[];
  readonly assistantIntro: string;
  readonly microActions: readonly ThreadMicroAction[];
  readonly messages?: readonly ChatTurnMessageView[] | undefined;
  readonly awaitingReply?: boolean | undefined;
  readonly favorite?: boolean | undefined;
  readonly parentThreadId?: string | undefined;
  readonly executionMode?: 'dag' | 'swarm' | undefined;
  readonly swarmRunId?: string | null | undefined;
  readonly goalId?: string | null | undefined;
}

export interface ScheduledOccurrenceNavigation {
  readonly client: GatewayClient;
  readonly refreshDiscussionSessions: () => Promise<void>;
  readonly onDraftLoaded: (draft: DraftThreadTurn) => void;
  readonly onSelectThread: (thread: ThreadSummary) => void;
}

export function isTerminalScheduledOccurrenceStatus(status: ScheduledOccurrenceStatus): boolean {
  return (
    status === 'completed' ||
    status === 'failed' ||
    status === 'blocked' ||
    status === 'skipped' ||
    status === 'dispatch_unknown'
  );
}

export function hasActiveScheduledOccurrence(schedules: readonly ScheduledJobItem[]): boolean {
  return schedules.some(
    (item) =>
      item.lastOccurrence !== null &&
      !isTerminalScheduledOccurrenceStatus(item.lastOccurrence.status),
  );
}

export function startScheduledViewRefreshLoop(params: {
  readonly enabled: boolean;
  readonly client: GatewayClient;
  readonly onSchedules: (schedules: readonly ScheduledJobItem[]) => void;
  readonly intervalMs?: number | undefined;
}): () => void {
  if (!params.enabled) {
    return () => undefined;
  }
  const controller = new AbortController();
  const refresh = (): void => {
    void params.client
      .fetchSchedules(controller.signal)
      .then((response) => {
        if (!controller.signal.aborted) {
          params.onSchedules(response.schedules);
        }
      })
      .catch(() => undefined);
  };
  refresh();
  const timer = globalThis.setInterval(refresh, params.intervalMs ?? 2_500);
  return () => {
    controller.abort();
    globalThis.clearInterval(timer);
  };
}

export function scheduledWorkspaceScope(
  workspace: { readonly isLocalDraft: boolean; readonly scope: ForgeWorkspaceScope | null } | null,
): ForgeWorkspaceScope | null {
  return workspace?.isLocalDraft === false ? workspace.scope : null;
}

function buildScheduledThreadSummary(
  job: ScheduledJobItem,
  occurrence: ScheduledOccurrence,
): ThreadSummary | null {
  if (job.action === null || occurrence.executionId === null) return null;
  const common = {
    workspaceId: job.workspaceId ?? '',
    goalId: null,
    title: job.title,
    relativeAge: 'now',
    unread: false,
    branchName: 'main',
  };
  if (job.action.kind === 'discussion') {
    return { ...common, id: occurrence.executionId, swarmRunId: null, kind: 'discussion' };
  }
  if (job.action.kind === 'swarm') {
    const mode = job.action.request.staged_dag_waves ? 'dag' : 'swarm';
    return {
      ...common,
      id: `${mode === 'dag' ? 'swarm-dag' : 'swarm'}-${occurrence.executionId}`,
      swarmRunId: occurrence.executionId,
      kind: 'execution',
      executionMode: mode,
    };
  }
  return {
    ...common,
    id: job.action.request.threadId,
    swarmRunId: null,
    kind: 'chat',
  };
}

function toScheduledChatDraft(
  job: ScheduledJobItem,
  response: Awaited<ReturnType<GatewayClient['getConsoleChat']>>,
): DraftThreadTurn {
  if (job.action === null || job.action.kind !== 'chat') {
    throw new Error('Scheduled action is no longer a chat request.');
  }
  const messages = response.messages.map((message) => {
    const role: ChatTurnMessageView['role'] = message.role === 'assistant' ? 'assistant' : 'user';
    return {
      id: message.messageId,
      role,
      content: message.content,
      modelLabel: message.modelId,
      effectLabel: message.effect,
      fastMode: message.fastMode,
      attachedSkillIds: message.attachedSkills,
      createdAtMs: message.createdAtMs,
    };
  });
  return {
    threadId: job.action.request.threadId,
    workspaceId: job.action.request.workspaceId,
    title: job.title,
    promptText: job.promptText,
    attachedSkillIds: response.messages.find((message) => message.role === 'user')?.attachedSkills ?? [],
    assistantIntro: '',
    microActions: [],
    messages,
  };
}

export function openScheduledOccurrence(
  job: ScheduledJobItem,
  occurrence: ScheduledOccurrence,
  navigation: ScheduledOccurrenceNavigation,
): void {
  const thread = buildScheduledThreadSummary(job, occurrence);
  if (thread === null || job.action === null) return;
  if (job.action.kind === 'discussion') {
    void navigation.refreshDiscussionSessions();
  } else if (job.action.kind === 'chat') {
    void navigation.client.getConsoleChat(job.action.request.threadId)
      .then((response) => navigation.onDraftLoaded(toScheduledChatDraft(job, response)))
      .catch(() => undefined);
  }
  navigation.onSelectThread(thread);
}
