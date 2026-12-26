import { decodeArray, enumOf, expectArray, expectBoolean, expectNonEmptyString, expectRecord, expectString, field, nonNegativeInt, nullableField, optionalNullableField, parseJsonText, positiveInt, WireDecodeError } from '../../../shared/decode';
import type { RawSseFrame } from '../sseParser';
import type { ConsoleNotificationCategory, ConsoleNotificationEventKind, ConsoleNotificationItem, ConsoleNotificationMutationResponse, ConsoleNotificationPubSubEvent, ConsoleNotificationTargetMode, ConsoleNotificationTone, ConsoleNotificationTriageAction, ConsoleNotificationTriageResponse } from '../types';

const CONSOLE_NOTIFICATION_CATEGORIES = [
  'discussion',
  'dag',
  'adr',
  'plan',
  'test',
  'execution',
  'schedule',
  'system',
] as const satisfies readonly ConsoleNotificationCategory[];

const CONSOLE_NOTIFICATION_TARGET_MODES = [
  'executions',
  'dag',
  'discussion',
  'scheduled',
  'schedule',
  'chat',
  'inbox',
  'decision',
  'organization',
  'notifications',
  'system',
  'home',
] as const satisfies readonly ConsoleNotificationTargetMode[];

const CONSOLE_NOTIFICATION_TONES = [
  'info',
  'success',
  'warning',
  'error',
] as const satisfies readonly ConsoleNotificationTone[];

const CONSOLE_NOTIFICATION_EVENT_KINDS = [
  'snapshot',
  'created',
  'updated',
  'read_all',
  'deleted',
  'cleared',
] as const satisfies readonly ConsoleNotificationEventKind[];

export function decodeConsoleNotificationItem(
  value: unknown,
  path = 'console.notificationItem',
): ConsoleNotificationItem {
  const rec = expectRecord(value, path);
  const targetMode = optionalNullableField(rec, 'targetMode', path, enumOf(CONSOLE_NOTIFICATION_TARGET_MODES));
  const projectId = optionalNullableField(rec, 'projectId', path, expectString);
  const workspaceId = optionalNullableField(rec, 'workspaceId', path, expectString);
  const entityId = optionalNullableField(rec, 'entityId', path, expectString);
  const nodeId = optionalNullableField(rec, 'nodeId', path, expectString);
  const eventSeq = optionalNullableField(rec, 'eventSeq', path, positiveInt);
  const archived =
    rec.archived === undefined ? undefined : expectBoolean(rec.archived, `${path}.archived`);
  return {
    id: field(rec, 'id', path, expectNonEmptyString),
    title: field(rec, 'title', path, expectNonEmptyString),
    body: field(rec, 'body', path, expectNonEmptyString),
    category: field(rec, 'category', path, enumOf(CONSOLE_NOTIFICATION_CATEGORIES)),
    tone: field(rec, 'tone', path, enumOf(CONSOLE_NOTIFICATION_TONES)),
    createdAtMs: field(rec, 'createdAtMs', path, nonNegativeInt),
    read: field(rec, 'read', path, expectBoolean),
    nativeDelivered: field(rec, 'nativeDelivered', path, expectBoolean),
    targetSessionId: nullableField(rec, 'targetSessionId', path, expectString),
    targetTurnSeq: optionalNullableField(rec, 'targetTurnSeq', path, positiveInt),
    epochNumber: optionalNullableField(rec, 'epochNumber', path, positiveInt),
    dedupeKey: optionalNullableField(rec, 'dedupeKey', path, expectString),
    ...(targetMode !== null ? { targetMode } : {}),
    ...(projectId !== null ? { projectId } : {}),
    ...(workspaceId !== null ? { workspaceId } : {}),
    ...(entityId !== null ? { entityId } : {}),
    ...(nodeId !== null ? { nodeId } : {}),
    ...(eventSeq !== null ? { eventSeq } : {}),
    ...(archived !== undefined ? { archived } : {}),
  };
}

export function decodeConsoleNotificationMutationResponse(value: unknown): ConsoleNotificationMutationResponse {
  const path = 'console.notificationMutation';
  const rec = expectRecord(value, path);
  return {
    ok: field(rec, 'ok', path, expectBoolean),
    redisConnected: field(rec, 'redisConnected', path, expectBoolean),
    unreadCount: field(rec, 'unreadCount', path, nonNegativeInt),
  };
}

const CONSOLE_NOTIFICATION_TRIAGE_ACTIONS = [
  'mark_read',
  'mark_unread',
  'archive',
] as const satisfies readonly ConsoleNotificationTriageAction[];

export function decodeConsoleNotificationTriageResponse(value: unknown): ConsoleNotificationTriageResponse {
  const path = 'console.notificationTriage';
  const rec = expectRecord(value, path);
  return {
    ok: field(rec, 'ok', path, expectBoolean),
    action: field(rec, 'action', path, enumOf(CONSOLE_NOTIFICATION_TRIAGE_ACTIONS)),
    redisConnected: field(rec, 'redisConnected', path, expectBoolean),
    affectedCount: field(rec, 'affectedCount', path, nonNegativeInt),
    affectedIds: decodeArray(
      field(rec, 'affectedIds', path, expectArray),
      `${path}.affectedIds`,
      expectString,
    ),
    unreadCount: field(rec, 'unreadCount', path, nonNegativeInt),
    revision: field(rec, 'revision', path, nonNegativeInt),
  };
}

export function decodeConsoleNotificationPubSubEvent(
  value: unknown,
  path = 'console.notificationPubSubEvent',
): ConsoleNotificationPubSubEvent {
  const rec = expectRecord(value, path);
  const kind = field(rec, 'kind', path, enumOf(CONSOLE_NOTIFICATION_EVENT_KINDS));
  const base = {
    revision: field(rec, 'revision', path, nonNegativeInt),
    timestampMs: field(rec, 'timestampMs', path, nonNegativeInt),
    redisConnected: field(rec, 'redisConnected', path, expectBoolean),
  };
  switch (kind) {
    case 'snapshot':
      return {
        ...base,
        kind,
        items:
          nullableField(rec, 'items', path, (inner, innerPath) =>
            decodeArray(expectArray(inner, innerPath), innerPath, decodeConsoleNotificationItem),
          ) ?? [],
      };
    case 'created':
    case 'updated':
      return {
        ...base,
        kind,
        item: nullableField(rec, 'item', path, decodeConsoleNotificationItem),
      };
    case 'deleted':
      return {
        ...base,
        kind,
        deletedId: nullableField(rec, 'deletedId', path, expectString),
      };
    case 'read_all':
    case 'cleared':
      return { ...base, kind };
  }
}

export function decodeConsoleNotificationStreamFrame(
  frame: RawSseFrame,
): ConsoleNotificationPubSubEvent | null {
  if (frame.event === 'keepalive' || frame.event === '') {
    return null;
  }
  if (frame.event === 'notification') {
    const parsed = parseJsonText(frame.data, 'console.notificationStream.notification');
    return decodeConsoleNotificationPubSubEvent(parsed, 'console.notificationStream.notification');
  }
  throw new WireDecodeError(
    'console.notificationStream',
    `unexpected SSE event "${String(frame.event)}"`,
  );
}
