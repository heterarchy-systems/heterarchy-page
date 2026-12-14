/**
 * Renderer-side helper for dual-channel notifications:
 * 1. Always records into the local persistent NotificationCenterStore + triggers a live
 *    in-app toast banner (so notifications are always visible even when macOS suppresses
 *    foreground or unsigned-dev Electron OS banners).
 * 2. Dispatches a native Electron desktop notification via `window.heterarchyDesktop.sendNotification`
 *    (falling back cleanly to browser `Notification` when granted).
 */

import {
  DESKTOP_NOTIFICATION_BODY_MAX_CHARS,
  DESKTOP_NOTIFICATION_TITLE_MAX_CHARS,
} from '../../shared/ipc';
import type { ConsoleNotificationTargetMode } from './notificationTypes';
import {
  defaultNotificationCenterStore,
  type AppNotificationCategory,
  type AppNotificationTone,
} from '../stores/notificationCenterStore';

export const DESKTOP_NOTIFICATIONS_ENABLED_KEY = 'heterarchy:desktop-notifications-enabled';

export interface DesktopNotificationOptions {
  readonly category?: AppNotificationCategory | undefined;
  readonly tone?: AppNotificationTone | undefined;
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

/** Returns whether desktop notifications are enabled (defaults to `true`). */
export function areDesktopNotificationsEnabled(): boolean {
  if (typeof window === 'undefined') {
    return true;
  }
  try {
    const stored = window.localStorage.getItem(DESKTOP_NOTIFICATIONS_ENABLED_KEY);
    return stored !== 'false';
  } catch {
    return true;
  }
}

/** Persists the user's desktop notification preference in `localStorage`. */
export function setDesktopNotificationsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(DESKTOP_NOTIFICATIONS_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota or sandboxed localStorage errors.
  }
}

async function dispatchNativeOsNotification(
  normalizedTitle: string,
  normalizedBody: string,
  dedupeKey: string | undefined,
): Promise<boolean> {
  const sendViaBridge = window.heterarchyDesktop?.sendNotification;
  if (sendViaBridge !== undefined) {
    try {
      return await sendViaBridge({
        title: normalizedTitle,
        body: normalizedBody,
        ...(dedupeKey !== undefined ? { dedupeKey } : {}),
      });
    } catch {
      return false;
    }
  }

  if (
    typeof globalThis.Notification === 'function' &&
    globalThis.Notification.permission === 'granted'
  ) {
    try {
      new globalThis.Notification(normalizedTitle, {
        body: normalizedBody,
        ...(dedupeKey !== undefined ? { tag: dedupeKey } : {}),
      });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Triggers a dual-channel notification (in-app toast + persistent history + native OS banner).
 * Returns `true` when the native OS notification transport succeeded, or `false` otherwise.
 */
export async function triggerDesktopNotification(
  title: string,
  body: string,
  options?: DesktopNotificationOptions,
): Promise<boolean> {
  if (!areDesktopNotificationsEnabled() || typeof window === 'undefined') {
    return false;
  }
  const normalizedTitle = title.trim().slice(0, DESKTOP_NOTIFICATION_TITLE_MAX_CHARS);
  const normalizedBody = body.trim().slice(0, DESKTOP_NOTIFICATION_BODY_MAX_CHARS);
  if (normalizedTitle.length === 0 || normalizedBody.length === 0) {
    return false;
  }

  const opts: DesktopNotificationOptions = options ?? {};
  const item = defaultNotificationCenterStore.pushIfNew({
    title: normalizedTitle,
    body: normalizedBody,
    category: opts.category ?? 'system',
    tone: opts.tone ?? 'info',
    targetSessionId: opts.targetSessionId,
    targetTurnSeq: opts.targetTurnSeq,
    epochNumber: opts.epochNumber,
    dedupeKey: opts.dedupeKey,
    targetMode: opts.targetMode,
    projectId: opts.projectId,
    workspaceId: opts.workspaceId,
    entityId: opts.entityId,
    nodeId: opts.nodeId,
    eventSeq: opts.eventSeq,
    nativeDelivered: false,
    deferGatewayPublish: true,
  });
  if (item === null) {
    return false;
  }

  const normalizedDedupeKey = opts.dedupeKey?.trim() || undefined;
  const nativeDelivered = await dispatchNativeOsNotification(
    normalizedTitle,
    normalizedBody,
    normalizedDedupeKey,
  );
  defaultNotificationCenterStore.completeDeferredPush(item.id, nativeDelivered);

  return nativeDelivered;
}
