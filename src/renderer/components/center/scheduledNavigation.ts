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
  readonly executionMode?: 'dag' | undefined;
  readonly dagRunId?: string | null | undefined;
  readonly goalId?: string | null | undefined;
}

export interface ScheduledOccurrenceNavigation {
  readonly client: GatewayClient;
  readonly refreshDiscussionSessions: () => Promise<void>;
  readonly onDraftLoaded: (draft: DraftThreadTurn) => void;
  readonly onSelectThread: (thread: ThreadSummary) => void;
  readonly onOpenDagRun: (id: string, workspaceId: string) => void;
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
  readonly onError?: (() => void) | undefined;
  readonly intervalMs?: number | undefined;
}): () => void {
  if (!params.enabled) {
    return () => undefined;
  }
  const controller = new AbortController();
  const intervalMs = params.intervalMs ?? 2_500;
  const isVisible = (): boolean =>
    typeof document === 'undefined' || document.visibilityState === 'visible';
  const refresh = (): void => {
    if (!isVisible()) return;
    void params.client
      .fetchSchedules(controller.signal)
      .then((response) => {
        if (!controller.signal.aborted) {
          params.onSchedules(response.schedules);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          params.onError?.();
        }
      });
  };
  let timer: ReturnType<typeof globalThis.setInterval> | null = null;
  const startIfVisible = (): void => {
    if (!isVisible()) return;
    refresh();
    if (timer === null) {
      timer = globalThis.setInterval(refresh, intervalMs);
    }
  };
  const handleVisibilityChange = (): void => {
    if (isVisible()) {
      startIfVisible();
    } else if (timer !== null) {
      globalThis.clearInterval(timer);
      timer = null;
    }
  };
  startIfVisible();
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }
  return () => {
    controller.abort();
    if (timer !== null) globalThis.clearInterval(timer);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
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
  if (occurrence.executionId === null) return null;
  const common = {
    workspaceId: job.workspaceId ?? '',
    goalId: null,
    title: job.title,
    relativeAge: 'now',
    unread: false,
  };
  if (occurrence.executionKind === 'discussion') {
    return { ...common, id: occurrence.executionId, dagRunId: null, kind: 'discussion' };
  }
  if (occurrence.executionKind !== 'chat' || job.action?.kind !== 'chat') return null;
  return {
    ...common,
    id: job.action.request.threadId,
    dagRunId: null,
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
  if (job.scheduleId !== occurrence.scheduleId || occurrence.executionId === null) return;
  // A schedule can be edited after a run. Its historical receipt owns the destination kind.
  if (occurrence.executionKind === 'dag') {
    if (job.workspaceId !== null) navigation.onOpenDagRun(occurrence.executionId, job.workspaceId);
    return;
  }
  const thread = buildScheduledThreadSummary(job, occurrence);
  if (thread === null) return;
  if (occurrence.executionKind === 'discussion') {
    void navigation.refreshDiscussionSessions();
  } else if (job.action?.kind === 'chat') {
    void navigation.client.getConsoleChat(job.action.request.threadId)
      .then((response) => navigation.onDraftLoaded(toScheduledChatDraft(job, response)))
      .catch(() => undefined);
  }
  navigation.onSelectThread(thread);
}
