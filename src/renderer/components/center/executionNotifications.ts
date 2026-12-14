import type { DagRunTerminalDisposition } from '../../api/types';
import { triggerDesktopNotification } from '../../api/desktopNotifications';
import { i18n } from '../../i18n';
import type { ThreadSummary } from '../types/uiModels';

const CHAT_LONG_TURN_NOTIFICATION_MS = 15_000;

export function notifyExecutionOutcome(params: {
  readonly disposition: DagRunTerminalDisposition | 'FAILED' | 'ABORTED';
  readonly title: string;
  readonly targetThreadId: string;
  readonly runId: string | null;
}): void {
  const dedupeSeed = params.runId ?? params.targetThreadId;
  if (params.disposition === 'ABORTED') {
    return;
  }
  if (params.disposition === 'DELIVERED') {
    void triggerDesktopNotification(
      i18n.t('notifications.dagCompletedTitle'),
      i18n.t('notifications.executionCompletedBody', { title: params.title, mode: 'DAG' }),
      {
        category: 'plan',
        tone: 'success',
        targetSessionId: params.targetThreadId,
        targetMode: 'executions',
        entityId: params.runId ?? params.targetThreadId,
        dedupeKey: `exec-done:${dedupeSeed}`,
      },
    );
    return;
  }
  if (params.disposition === 'NEEDS_USER_DECISION') {
    void triggerDesktopNotification(
      i18n.t('notifications.decisionNeededTitle'),
      i18n.t('notifications.decisionNeededBody', { title: params.title }),
      {
        category: 'plan',
        tone: 'warning',
        targetSessionId: params.targetThreadId,
        targetMode: 'executions',
        entityId: params.runId ?? params.targetThreadId,
        dedupeKey: `exec-decision:${dedupeSeed}`,
      },
    );
    return;
  }
  if (params.disposition === 'HOLD_UNRESOLVED') {
    void triggerDesktopNotification(
      i18n.t('notifications.executionHoldTitle'),
      i18n.t('notifications.executionHoldBody', { title: params.title }),
      {
        category: 'plan',
        tone: 'warning',
        targetSessionId: params.targetThreadId,
        targetMode: 'executions',
        entityId: params.runId ?? params.targetThreadId,
        dedupeKey: `exec-hold:${dedupeSeed}`,
      },
    );
    return;
  }
  void triggerDesktopNotification(
    i18n.t('notifications.executionErrorTitle'),
    i18n.t('notifications.executionErrorBody', { title: params.title }),
    {
      category: 'plan',
      tone: 'error',
      targetSessionId: params.targetThreadId,
      targetMode: 'executions',
      entityId: params.runId ?? params.targetThreadId,
      dedupeKey: `exec-error:${dedupeSeed}`,
    },
  );
}

export function notifyChatReplyIfLongOrUnfocused(params: {
  readonly title: string;
  readonly targetThreadId: string;
  readonly turnId: string;
  readonly elapsedMs: number;
}): void {
  const unfocused = typeof document !== 'undefined' && typeof document.hasFocus === 'function' && !document.hasFocus();
  if (!unfocused && params.elapsedMs < CHAT_LONG_TURN_NOTIFICATION_MS) {
    return;
  }
  void triggerDesktopNotification(
    i18n.t('notifications.chatReplyTitle'),
    i18n.t('notifications.chatReplyBody', { title: params.title }),
    {
      category: 'system',
      tone: 'info',
      targetSessionId: params.targetThreadId,
      targetMode: 'chat',
      entityId: params.targetThreadId,
      dedupeKey: `chat-reply:${params.turnId}`,
    },
  );
}

export function findThreadSummaryByNotificationTarget(params: {
  readonly targetId: string;
  readonly allThreadLists: readonly (readonly ThreadSummary[])[];
}): ThreadSummary | null {
  const trimmed = params.targetId.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const runIdCandidate = trimmed.startsWith('exec-') ? trimmed.slice('exec-'.length) : trimmed;
  for (const list of params.allThreadLists) {
    const exact = list.find(
      (item) =>
        item.id === trimmed ||
        (item.dagRunId !== null && item.dagRunId === runIdCandidate),
    );
    if (exact !== undefined) {
      return exact;
    }
  }
  return null;
}
