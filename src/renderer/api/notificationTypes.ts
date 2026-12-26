export type ConsoleNotificationCategory =
  | 'discussion'
  | 'dag'
  | 'adr'
  | 'plan'
  | 'test'
  | 'execution'
  | 'schedule'
  | 'system';

export type ConsoleNotificationTone = 'info' | 'success' | 'warning' | 'error';

export type ConsoleNotificationTargetMode =
  | 'executions'
  | 'dag'
  | 'discussion'
  | 'scheduled'
  | 'schedule'
  | 'chat'
  | 'inbox'
  | 'decision'
  | 'organization'
  | 'notifications'
  | 'system'
  | 'home';

export type ConsoleNotificationEventKind =
  | 'snapshot'
  | 'created'
  | 'updated'
  | 'read_all'
  | 'deleted'
  | 'cleared';

export interface ConsoleNotificationItem {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly category: ConsoleNotificationCategory;
  readonly tone: ConsoleNotificationTone;
  readonly createdAtMs: number;
  readonly read: boolean;
  readonly nativeDelivered: boolean;
  readonly targetSessionId: string | null;
  readonly targetTurnSeq?: number | null | undefined;
  readonly epochNumber?: number | null | undefined;
  readonly dedupeKey?: string | null | undefined;
  readonly targetMode?: ConsoleNotificationTargetMode | null | undefined;
  readonly projectId?: string | null | undefined;
  readonly workspaceId?: string | null | undefined;
  readonly entityId?: string | null | undefined;
  readonly nodeId?: string | null | undefined;
  readonly eventSeq?: number | null | undefined;
  readonly archived?: boolean | undefined;
}

export interface PublishConsoleNotificationRequest {
  readonly title: string;
  readonly body: string;
  readonly category?: ConsoleNotificationCategory | undefined;
  readonly tone?: ConsoleNotificationTone | undefined;
  readonly nativeDelivered?: boolean | undefined;
  readonly targetSessionId?: string | null | undefined;
  readonly targetTurnSeq?: number | null | undefined;
  readonly epochNumber?: number | null | undefined;
  readonly dedupeKey?: string | null | undefined;
  readonly targetMode?: ConsoleNotificationTargetMode | null | undefined;
  readonly projectId?: string | null | undefined;
  readonly workspaceId?: string | null | undefined;
  readonly entityId?: string | null | undefined;
  readonly nodeId?: string | null | undefined;
  readonly eventSeq?: number | null | undefined;
}

export interface ConsoleNotificationListResponse {
  readonly redisConnected: boolean;
  readonly channel: string;
  readonly retentionDays: number;
  readonly items: readonly ConsoleNotificationItem[];
}

export interface ConsoleNotificationMutationResponse {
  readonly ok: boolean;
  readonly redisConnected: boolean;
  readonly unreadCount: number;
}

export type ConsoleNotificationTriageAction = 'mark_read' | 'mark_unread' | 'archive';

export interface TriageConsoleNotificationsRequest {
  readonly action: ConsoleNotificationTriageAction;
  readonly notificationIds?: readonly string[] | undefined;
  readonly category?: ConsoleNotificationCategory | undefined;
  readonly projectId?: string | undefined;
}

export interface ConsoleNotificationTriageResponse {
  readonly ok: boolean;
  readonly action: ConsoleNotificationTriageAction;
  readonly redisConnected: boolean;
  readonly affectedCount: number;
  readonly affectedIds: readonly string[];
  readonly unreadCount: number;
  readonly revision: number;
}

export type WireConsoleNotificationCategory =
  | 'discussion'
  | 'dag'
  | 'schedule'
  | 'adr'
  | 'plan'
  | 'test'
  | 'system';

export type WireConsoleNotificationTargetMode =
  | 'home'
  | 'decision'
  | 'notifications'
  | 'chat'
  | 'discussion'
  | 'dag'
  | 'schedule'
  | 'organization'
  | 'system';

/** Maps UI/wire notification categories to Gateway's closed `ConsoleNotificationCategoryEnum`. */
export function toWireNotificationCategory(
  category: ConsoleNotificationCategory,
): WireConsoleNotificationCategory {
  return category === 'execution' ? 'dag' : category;
}

/** Maps UI navigation modes/aliases to Gateway's closed `ConsoleNotificationTargetModeEnum`. */
export function toWireNotificationTargetMode(
  mode: ConsoleNotificationTargetMode,
): WireConsoleNotificationTargetMode {
  switch (mode) {
    case 'executions':
      return 'dag';
    case 'scheduled':
      return 'schedule';
    case 'inbox':
      return 'decision';
    case 'home':
    case 'decision':
    case 'notifications':
    case 'chat':
    case 'discussion':
    case 'dag':
    case 'schedule':
    case 'organization':
    case 'system':
      return mode;
  }
}

interface ConsoleNotificationPubSubEventBase {
  readonly revision: number;
  readonly timestampMs: number;
  readonly redisConnected: boolean;
}

export type ConsoleNotificationPubSubEvent =
  | (ConsoleNotificationPubSubEventBase & {
      readonly kind: 'snapshot';
      readonly items: readonly ConsoleNotificationItem[];
    })
  | (ConsoleNotificationPubSubEventBase & {
      readonly kind: 'created' | 'updated';
      readonly item: ConsoleNotificationItem | null;
    })
  | (ConsoleNotificationPubSubEventBase & {
      readonly kind: 'deleted';
      readonly deletedId: string | null;
    })
  | (ConsoleNotificationPubSubEventBase & {
      readonly kind: 'read_all' | 'cleared';
    });

export function buildPublishNotificationWireBody(
  request: PublishConsoleNotificationRequest,
): Record<string, unknown> {
  const projectId = request.projectId ?? request.workspaceId ?? undefined;
  const targetMode =
    request.targetMode !== undefined && request.targetMode !== null
      ? toWireNotificationTargetMode(request.targetMode)
      : undefined;
  return {
    title: request.title,
    body: request.body,
    category: toWireNotificationCategory(request.category ?? 'system'),
    tone: request.tone ?? 'info',
    nativeDelivered: request.nativeDelivered ?? false,
    targetSessionId: request.targetSessionId ?? null,
    ...(targetMode !== undefined ? { targetMode } : {}),
    ...(projectId !== undefined ? { projectId } : {}),
    ...(request.entityId !== undefined && request.entityId !== null
      ? { entityId: request.entityId }
      : {}),
    ...(request.nodeId !== undefined && request.nodeId !== null ? { nodeId: request.nodeId } : {}),
    ...(request.eventSeq !== undefined && request.eventSeq !== null
      ? { eventSeq: request.eventSeq }
      : {}),
    ...(request.targetTurnSeq !== undefined ? { targetTurnSeq: request.targetTurnSeq } : {}),
    ...(request.epochNumber !== undefined ? { epochNumber: request.epochNumber } : {}),
    ...(request.dedupeKey !== undefined ? { dedupeKey: request.dedupeKey } : {}),
  };
}
