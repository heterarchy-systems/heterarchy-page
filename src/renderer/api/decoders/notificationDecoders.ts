// Domain decoders (notificationDecoders) — split from src/renderer/api/decoders.ts.

import { WireDecodeError, decodeArray, expectArray, expectBoolean, expectEnum, expectInteger, expectNonEmptyString, expectRecord, expectString, parseJsonText, requireField } from '../../../shared/decode';
import { optionalNullableField, requireNullableField } from './consoleChatDecoders';
import type { RawSseFrame } from '../sseParser';
import type { ConsoleNotificationCategory, ConsoleNotificationEventKind, ConsoleNotificationItem, ConsoleNotificationListResponse, ConsoleNotificationMutationResponse, ConsoleNotificationPubSubEvent, ConsoleNotificationTargetMode, ConsoleNotificationTone, ConsoleNotificationTriageAction, ConsoleNotificationTriageResponse } from '../types';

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
  const targetMode = optionalNullableField(rec, 'targetMode', path, (inner, innerPath) =>
    expectEnum(inner, innerPath, CONSOLE_NOTIFICATION_TARGET_MODES),
  );
  const projectId = optionalNullableField(rec, 'projectId', path, expectString);
  const workspaceId = optionalNullableField(rec, 'workspaceId', path, expectString);
  const entityId = optionalNullableField(rec, 'entityId', path, expectString);
  const nodeId = optionalNullableField(rec, 'nodeId', path, expectString);
  const eventSeq = optionalNullableField(rec, 'eventSeq', path, (inner, innerPath) =>
    expectInteger(inner, innerPath, { min: 1 }),
  );
  const archived =
    rec.archived === undefined ? undefined : expectBoolean(rec.archived, `${path}.archived`);
  return {
    id: expectNonEmptyString(requireField(rec, 'id', path), `${path}.id`),
    title: expectNonEmptyString(requireField(rec, 'title', path), `${path}.title`),
    body: expectNonEmptyString(requireField(rec, 'body', path), `${path}.body`),
    category: expectEnum(
      requireField(rec, 'category', path),
      `${path}.category`,
      CONSOLE_NOTIFICATION_CATEGORIES,
    ),
    tone: expectEnum(requireField(rec, 'tone', path), `${path}.tone`, CONSOLE_NOTIFICATION_TONES),
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`, {
      min: 0,
    }),
    read: expectBoolean(requireField(rec, 'read', path), `${path}.read`),
    nativeDelivered: expectBoolean(
      requireField(rec, 'nativeDelivered', path),
      `${path}.nativeDelivered`,
    ),
    targetSessionId: requireNullableField(rec, 'targetSessionId', path, expectString),
    targetTurnSeq: optionalNullableField(rec, 'targetTurnSeq', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 1 }),
    ),
    epochNumber: optionalNullableField(rec, 'epochNumber', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 1 }),
    ),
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

export function decodeConsoleNotificationListResponse(
  value: unknown,
  path = 'console.notifications',
): ConsoleNotificationListResponse {
  const rec = expectRecord(value, path);
  return {
    redisConnected: expectBoolean(
      requireField(rec, 'redisConnected', path),
      `${path}.redisConnected`,
    ),
    channel: expectString(requireField(rec, 'channel', path), `${path}.channel`),
    retentionDays: expectInteger(
      requireField(rec, 'retentionDays', path),
      `${path}.retentionDays`,
      { min: 1 },
    ),
    items: decodeArray(
      expectArray(requireField(rec, 'items', path), `${path}.items`),
      `${path}.items`,
      decodeConsoleNotificationItem,
    ),
  };
}

export function decodeConsoleNotificationMutationResponse(
  value: unknown,
  path = 'console.notificationMutation',
): ConsoleNotificationMutationResponse {
  const rec = expectRecord(value, path);
  return {
    ok: expectBoolean(requireField(rec, 'ok', path), `${path}.ok`),
    redisConnected: expectBoolean(
      requireField(rec, 'redisConnected', path),
      `${path}.redisConnected`,
    ),
    unreadCount: expectInteger(requireField(rec, 'unreadCount', path), `${path}.unreadCount`, {
      min: 0,
    }),
  };
}

const CONSOLE_NOTIFICATION_TRIAGE_ACTIONS = [
  'mark_read',
  'mark_unread',
  'archive',
] as const satisfies readonly ConsoleNotificationTriageAction[];

export function decodeConsoleNotificationTriageResponse(
  value: unknown,
  path = 'console.notificationTriage',
): ConsoleNotificationTriageResponse {
  const rec = expectRecord(value, path);
  return {
    ok: expectBoolean(requireField(rec, 'ok', path), `${path}.ok`),
    action: expectEnum(
      requireField(rec, 'action', path),
      `${path}.action`,
      CONSOLE_NOTIFICATION_TRIAGE_ACTIONS,
    ),
    redisConnected: expectBoolean(
      requireField(rec, 'redisConnected', path),
      `${path}.redisConnected`,
    ),
    affectedCount: expectInteger(
      requireField(rec, 'affectedCount', path),
      `${path}.affectedCount`,
      { min: 0 },
    ),
    affectedIds: decodeArray(
      expectArray(requireField(rec, 'affectedIds', path), `${path}.affectedIds`),
      `${path}.affectedIds`,
      expectString,
    ),
    unreadCount: expectInteger(requireField(rec, 'unreadCount', path), `${path}.unreadCount`, {
      min: 0,
    }),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 0 }),
  };
}

export function decodeConsoleNotificationPubSubEvent(
  value: unknown,
  path = 'console.notificationPubSubEvent',
): ConsoleNotificationPubSubEvent {
  const rec = expectRecord(value, path);
  const kind = expectEnum(
    requireField(rec, 'kind', path),
    `${path}.kind`,
    CONSOLE_NOTIFICATION_EVENT_KINDS,
  );
  const base = {
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 0 }),
    timestampMs: expectInteger(requireField(rec, 'timestampMs', path), `${path}.timestampMs`, {
      min: 0,
    }),
    redisConnected: expectBoolean(
      requireField(rec, 'redisConnected', path),
      `${path}.redisConnected`,
    ),
  };
  switch (kind) {
    case 'snapshot':
      return {
        ...base,
        kind,
        items:
          requireNullableField(rec, 'items', path, (inner, innerPath) =>
            decodeArray(expectArray(inner, innerPath), innerPath, decodeConsoleNotificationItem),
          ) ?? [],
      };
    case 'created':
    case 'updated':
      return {
        ...base,
        kind,
        item: requireNullableField(rec, 'item', path, decodeConsoleNotificationItem),
      };
    case 'deleted':
      return {
        ...base,
        kind,
        deletedId: requireNullableField(rec, 'deletedId', path, expectString),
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
