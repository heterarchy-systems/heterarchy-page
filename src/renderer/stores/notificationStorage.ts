import { expectRecord } from '../../shared/decode';
import type { ConsoleNotificationCategory } from '../api/types';
import {
  extractNotificationDeepLinkMeta,
  type NotificationDeepLinkMeta,
} from './notificationTriageModel';

export const NOTIFICATION_HISTORY_STORAGE_KEY = 'heterarchy:notification-history:v1';
export const MAX_NOTIFICATION_HISTORY = 100;
export const NOTIFICATION_RETENTION_DAYS = 3;
export const NOTIFICATION_RETENTION_MS = NOTIFICATION_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export type AppNotificationCategory = ConsoleNotificationCategory;
export type AppNotificationTone = 'info' | 'success' | 'warning' | 'error';

export interface AppNotificationItem extends NotificationDeepLinkMeta {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly category: AppNotificationCategory;
  readonly tone: AppNotificationTone;
  readonly createdAtMs: number;
  readonly read: boolean;
  readonly nativeDelivered: boolean;
}

export function isNotificationWithinRetention(
  createdAtMs: number,
  nowMs: number = Date.now(),
): boolean {
  return nowMs - createdAtMs <= NOTIFICATION_RETENTION_MS;
}

function isNotificationCategory(value: unknown): value is AppNotificationCategory {
  return (
    value === 'discussion' ||
    value === 'dag' ||
    value === 'adr' ||
    value === 'plan' ||
    value === 'test' ||
    value === 'execution' ||
    value === 'schedule' ||
    value === 'system'
  );
}

function isNotificationTone(value: unknown): value is AppNotificationTone {
  return value === 'info' || value === 'success' || value === 'warning' || value === 'error';
}

function decodeStoredNotificationItem(
  raw: unknown,
  nowMs: number,
): { readonly item: AppNotificationItem | null; readonly expired: boolean } {
  let rec: Record<string, unknown>;
  try {
    rec = expectRecord(raw, 'notification');
  } catch {
    return { item: null, expired: false };
  }
  const id = typeof rec.id === 'string' ? rec.id.trim() : '';
  const title = typeof rec.title === 'string' ? rec.title.trim() : '';
  const body = typeof rec.body === 'string' ? rec.body.trim() : '';
  const createdAtMs =
    typeof rec.createdAtMs === 'number' && Number.isFinite(rec.createdAtMs)
      ? rec.createdAtMs
      : null;

  if (id.length === 0 || title.length === 0 || body.length === 0 || createdAtMs === null) {
    return { item: null, expired: false };
  }
  if (!isNotificationWithinRetention(createdAtMs, nowMs)) {
    return { item: null, expired: true };
  }

  return {
    item: {
      id,
      title,
      body,
      category: isNotificationCategory(rec.category) ? rec.category : 'system',
      tone: isNotificationTone(rec.tone) ? rec.tone : 'info',
      createdAtMs,
      read: rec.read === true,
      nativeDelivered: rec.nativeDelivered === true,
      ...extractNotificationDeepLinkMeta(rec),
    },
    expired: false,
  };
}

export function readRawNotificationStorageValue(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage.getItem(NOTIFICATION_HISTORY_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function writePersistedNotifications(items: readonly AppNotificationItem[]): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(NOTIFICATION_HISTORY_STORAGE_KEY);
      return null;
    }
    const serialized = JSON.stringify(items.slice(0, MAX_NOTIFICATION_HISTORY));
    window.localStorage.setItem(NOTIFICATION_HISTORY_STORAGE_KEY, serialized);
    return serialized;
  } catch {
    return null;
  }
}

export function readPersistedNotifications(): {
  readonly items: readonly AppNotificationItem[];
  readonly rawAfterPrune: string | null;
} {
  const raw = readRawNotificationStorageValue();
  if (raw === null || raw.trim().length === 0) {
    return { items: [], rawAfterPrune: raw };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return { items: [], rawAfterPrune: raw };
    }
    const decoded: AppNotificationItem[] = [];
    let prunedAny = false;
    const nowMs = Date.now();
    for (const entry of parsed) {
      const result = decodeStoredNotificationItem(entry, nowMs);
      if (result.expired) {
        prunedAny = true;
      }
      if (result.item !== null) {
        decoded.push(result.item);
      }
      if (decoded.length >= MAX_NOTIFICATION_HISTORY) {
        break;
      }
    }
    const rawAfterPrune = prunedAny ? writePersistedNotifications(decoded) : raw;
    return { items: decoded, rawAfterPrune };
  } catch {
    return { items: [], rawAfterPrune: raw };
  }
}
