import type { TFunction } from 'i18next';
import { triggerDesktopNotification } from '../../api/desktopNotifications';
import type { DiscussionSessionResponse } from '../../api/types';

/** Notify only from a persisted completion row, keeping its epoch and final turn as the target. */
export function notifyCompletedDiscussion(params: {
  readonly session: DiscussionSessionResponse;
  readonly t: TFunction;
}): void {
  const { session, t } = params;
  const completion = session.latestCompletion;
  if (
    session.status !== 'completed' ||
    completion === null ||
    completion === undefined ||
    completion.epochNumber < 1 ||
    completion.conclusionTurnSeq < 1
  ) {
    return;
  }
  const headline = completion.summaryHeadline.trim();
  const summary =
    headline.length > 0
      ? headline
      : t('discussionRoom.room.notifyCompletedBody', { title: session.title });
  void triggerDesktopNotification(
    t('discussionRoom.room.notifyCompletedTitle'),
    `${String(completion.epochNumber)}회차 — ${summary}`,
    {
      category: 'discussion',
      tone: 'success',
      targetSessionId: session.sessionId,
      targetTurnSeq: completion.conclusionTurnSeq,
      targetMode: 'discussion',
      workspaceId: session.workspaceId,
      entityId: session.sessionId,
      eventSeq: completion.conclusionTurnSeq,
      epochNumber: completion.epochNumber,
      dedupeKey: `disc-epoch:${session.sessionId}:${String(completion.epochNumber)}`,
    },
  );
}
