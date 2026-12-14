/**
 * Redis Pub/Sub + 3-day TTL (`EX 259200`) notification center store (`useSyncExternalStore`).
 *
 * When connected to `heterarchy-gateway`, publishes mutations to `/diagnostics/console/notifications*`
 * (backed by Redis 3-day TTL + `PUBLISH heterarchy:notifications:pubsub`) and subscribes to live
 * SSE frames (`/diagnostics/console/notifications/stream`) so cross-window and daemon-emitted
 * notifications arrive in real time. Automatically mirrors and falls back to a bounded 3-day
 * `localStorage` ring buffer (`MAX_NOTIFICATION_HISTORY = 100`) when Gateway is offline or in
 * standalone component tests.
 */

import { useSyncExternalStore } from 'react';
import {
  toWireNotificationCategory,
  type ConsoleNotificationItem,
  type ConsoleNotificationListResponse,
  type ConsoleNotificationMutationResponse,
  type ConsoleNotificationPubSubEvent,
  type ConsoleNotificationTargetMode,
  type ConsoleNotificationTriageResponse,
  type PublishConsoleNotificationRequest,
  type TriageConsoleNotificationsRequest,
} from '../api/types';
import {
  MAX_NOTIFICATION_HISTORY,
  NOTIFICATION_HISTORY_STORAGE_KEY,
  NOTIFICATION_RETENTION_DAYS,
  NOTIFICATION_RETENTION_MS,
  isNotificationWithinRetention,
  readPersistedNotifications,
  readRawNotificationStorageValue,
  writePersistedNotifications,
  type AppNotificationCategory,
  type AppNotificationItem,
  type AppNotificationTone,
} from './notificationStorage';
import {
  extractNotificationDeepLinkMeta,
  mergeIncomingWithLocalTriageIntent,
  type NotificationDeepLinkMeta,
} from './notificationTriageModel';

export {
  MAX_NOTIFICATION_HISTORY,
  NOTIFICATION_HISTORY_STORAGE_KEY,
  NOTIFICATION_RETENTION_DAYS,
  NOTIFICATION_RETENTION_MS,
  isNotificationWithinRetention,
};
export type { AppNotificationCategory, AppNotificationItem, AppNotificationTone };

export const NOTIFICATION_REDIS_CHANNEL = 'heterarchy:notifications:pubsub';
export const MAX_VISIBLE_TOASTS = 3;
export const DEFAULT_TOAST_DURATION_MS = 4_800;
const OPTIMISTIC_CORRELATION_WINDOW_MS = 8_000;

export interface PushAppNotificationInput {
  readonly title: string;
  readonly body: string;
  readonly category?: AppNotificationCategory | undefined;
  readonly tone?: AppNotificationTone | undefined;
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
  readonly deferGatewayPublish?: boolean | undefined;
  readonly toastDurationMs?: number | undefined;
  readonly createdAtMs?: number | undefined;
}

export interface NotificationCenterSnapshot {
  readonly items: readonly AppNotificationItem[];
  readonly unreadCount: number;
  readonly activeToasts: readonly AppNotificationItem[];
  readonly ringBurstKey: number;
  readonly redisConnected: boolean;
  readonly pubsubChannel: string;
}

export interface NotificationPubSubTransport {
  listConsoleNotifications(signal?: AbortSignal): Promise<ConsoleNotificationListResponse>;
  publishConsoleNotification(
    request: PublishConsoleNotificationRequest,
    signal?: AbortSignal,
  ): Promise<ConsoleNotificationItem>;
  markConsoleNotificationRead(
    notificationId: string,
    signal?: AbortSignal,
  ): Promise<ConsoleNotificationMutationResponse>;
  markAllConsoleNotificationsRead(
    signal?: AbortSignal,
  ): Promise<ConsoleNotificationMutationResponse>;
  deleteConsoleNotification(
    notificationId: string,
    signal?: AbortSignal,
  ): Promise<ConsoleNotificationMutationResponse>;
  clearConsoleNotifications(signal?: AbortSignal): Promise<ConsoleNotificationMutationResponse>;
  triageConsoleNotifications?(
    request: TriageConsoleNotificationsRequest,
    signal?: AbortSignal,
  ): Promise<ConsoleNotificationTriageResponse>;
  streamConsoleNotifications(
    onEvent: (event: ConsoleNotificationPubSubEvent) => void,
    signal?: AbortSignal,
  ): Promise<void>;
}

function normalizeOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function dedupeNotificationItems(
  items: readonly AppNotificationItem[],
): readonly AppNotificationItem[] {
  const seenIds = new Set<string>();
  const seenDedupeKeys = new Set<string>();
  const deduped: AppNotificationItem[] = [];
  for (const item of items) {
    if (seenIds.has(item.id)) {
      continue;
    }
    if (item.dedupeKey !== undefined) {
      if (seenDedupeKeys.has(item.dedupeKey)) {
        continue;
      }
      seenDedupeKeys.add(item.dedupeKey);
    }
    seenIds.add(item.id);
    deduped.push(item);
  }
  return deduped;
}

function buildOptionalNotificationMeta(input: {
  readonly targetSessionId?: unknown;
  readonly targetTurnSeq?: unknown;
  readonly epochNumber?: unknown;
  readonly dedupeKey?: unknown;
  readonly targetMode?: unknown;
  readonly projectId?: unknown;
  readonly workspaceId?: unknown;
  readonly entityId?: unknown;
  readonly nodeId?: unknown;
  readonly eventSeq?: unknown;
  readonly archived?: unknown;
}): NotificationDeepLinkMeta {
  return extractNotificationDeepLinkMeta(input);
}

function matchesOptimisticNotification(
  existing: AppNotificationItem,
  incoming: AppNotificationItem,
  pendingLocalIds: ReadonlySet<string>,
): boolean {
  if (!pendingLocalIds.has(existing.id)) {
    return false;
  }
  if (incoming.dedupeKey !== undefined && existing.dedupeKey === incoming.dedupeKey) {
    return true;
  }
  return (
    existing.title === incoming.title &&
    existing.body === incoming.body &&
    toWireNotificationCategory(existing.category) === toWireNotificationCategory(incoming.category) &&
    existing.tone === incoming.tone &&
    Math.abs(incoming.createdAtMs - existing.createdAtMs) <= OPTIMISTIC_CORRELATION_WINDOW_MS
  );
}

function wireItemToAppNotification(raw: ConsoleNotificationItem): AppNotificationItem {
  return {
    id: raw.id,
    title: raw.title,
    body: raw.body,
    category: raw.category,
    tone: raw.tone,
    createdAtMs: raw.createdAtMs,
    read: raw.read,
    nativeDelivered: raw.nativeDelivered,
    ...extractNotificationDeepLinkMeta(raw),
  };
}

export class NotificationCenterStore {
  private items: readonly AppNotificationItem[];
  private activeToasts: readonly AppNotificationItem[] = [];
  private ringBurstKey = 0;
  private nextSeq = 1;
  private lastServerRevision = 0;
  private redisConnected = false;
  private pubsubChannel = NOTIFICATION_REDIS_CHANNEL;
  private transport: NotificationPubSubTransport | null = null;
  private activePubSubController: AbortController | null = null;
  private lastSerializedJson: string | null;
  private snapshot: NotificationCenterSnapshot;
  private readonly listeners = new Set<() => void>();
  private readonly toastTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly toastRemainingMs = new Map<string, number>();
  private readonly toastStartedAtMs = new Map<string, number>();
  private readonly pendingLocalIds = new Set<string>();
  private readonly locallyPublishedServerIds = new Set<string>();
  private readonly pendingReadIds = new Set<string>();
  private readonly pendingDeleteIds = new Set<string>();
  private readonly localArchiveIntentById = new Map<string, boolean>();
  private readonly localReadIntentById = new Map<string, boolean>();

  public constructor() {
    const loaded = readPersistedNotifications();
    this.items = loaded.items;
    this.lastSerializedJson = loaded.rawAfterPrune;
    this.snapshot = this.computeSnapshot();
  }

  public readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public readonly getSnapshot = (): NotificationCenterSnapshot => {
    this.reconcileStorageState();
    return this.snapshot;
  };

  /**
   * Connects this store to Gateway's Redis Pub/Sub SSE stream and HTTP mutation endpoints.
   * Automatically reconnects on transient network drops until the returned cleanup runs.
   */
  public connectPubSub(transport: NotificationPubSubTransport): () => void {
    this.activePubSubController?.abort();
    this.transport = transport;
    const controller = new AbortController();
    this.activePubSubController = controller;

    const isAborted = (): boolean => controller.signal.aborted;

    const runStreamLoop = async (): Promise<void> => {
      let attempt = 0;
      while (!isAborted()) {
        const delivery = { received: false };
        try {
          await transport.streamConsoleNotifications((event) => {
            if (!isAborted()) {
              delivery.received = true;
              attempt = 0;
              this.applyPubSubEvent(event);
            }
          }, controller.signal);
          attempt = delivery.received ? 0 : attempt + 1;
        } catch {
          if (isAborted()) {
            break;
          }
          if (this.redisConnected) {
            this.redisConnected = false;
            this.emit();
          }
          attempt += 1;
        }

        if (isAborted()) {
          break;
        }

        const backoffMs = Math.min(5_000, 1_200 * Math.max(1, attempt));
        await new Promise<void>((resolve) => {
          const onAbort = (): void => {
            clearTimeout(timer);
            controller.signal.removeEventListener('abort', onAbort);
            resolve();
          };
          const timer = setTimeout(() => {
            controller.signal.removeEventListener('abort', onAbort);
            resolve();
          }, backoffMs);
          controller.signal.addEventListener('abort', onAbort, { once: true });
        });
      }
    };

    void runStreamLoop();

    return () => {
      controller.abort();
      if (this.activePubSubController === controller) {
        this.activePubSubController = null;
      }
      if (this.transport === transport) {
        this.transport = null;
      }
      if (this.redisConnected) {
        this.redisConnected = false;
        this.emit();
      }
    };
  }

  /** Applies an incoming Redis Pub/Sub SSE event (`snapshot`, `created`, `updated`, `read_all`, `deleted`, `cleared`). */
  public applyPubSubEvent(event: ConsoleNotificationPubSubEvent): void {
    this.reconcileStorageState();
    const nowMs = Date.now();
    this.redisConnected = event.redisConnected;
    if (event.kind === 'snapshot') {
      this.lastServerRevision = event.revision;
    } else if (event.revision <= this.lastServerRevision) {
      return;
    } else if (event.revision !== this.lastServerRevision + 1) {
      return;
    } else {
      this.lastServerRevision = event.revision;
    }

    switch (event.kind) {
      case 'snapshot': {
        this.applyPubSubSnapshot(event.items ?? [], nowMs);
        return;
      }

      case 'created': {
        this.applyPubSubCreated(event.item, nowMs);
        return;
      }

      case 'updated': {
        if (event.item === null) {
          this.emit();
          return;
        }
        const updated = this.mergeIncomingItem(wireItemToAppNotification(event.item));
        this.items = this.items.map((existing) =>
          existing.id === updated.id ? updated : existing,
        );
        this.activeToasts = this.activeToasts
          .map((toast) => (toast.id === updated.id ? updated : toast))
          .filter((toast) => toast.archived !== true);
        this.lastSerializedJson = writePersistedNotifications(this.items);
        this.emit();
        return;
      }

      case 'read_all': {
        this.items = this.items.map((existing) =>
          existing.read ? existing : { ...existing, read: true },
        );
        this.lastSerializedJson = writePersistedNotifications(this.items);
        this.emit();
        return;
      }

      case 'deleted': {
        const deletedId = event.deletedId;
        if (deletedId === null || deletedId.length === 0) {
          this.emit();
          return;
        }
        this.clearToastTimer(deletedId);
        this.items = this.items.filter((existing) => existing.id !== deletedId);
        this.activeToasts = this.activeToasts.filter((toast) => toast.id !== deletedId);
        this.lastSerializedJson = writePersistedNotifications(this.items);
        this.emit();
        return;
      }

      case 'cleared': {
        for (const id of this.toastTimers.keys()) {
          this.clearToastTimer(id);
        }
        this.pendingLocalIds.clear();
        this.localArchiveIntentById.clear();
        this.localReadIntentById.clear();
        this.items = [];
        this.activeToasts = [];
        this.lastSerializedJson = writePersistedNotifications([]);
        this.emit();
        return;
      }
    }
  }

  private mergeIncomingItem(item: AppNotificationItem): AppNotificationItem {
    return mergeIncomingWithLocalTriageIntent(
      item,
      this.localArchiveIntentById,
      this.localReadIntentById,
    );
  }

  private dispatchGatewayTriage(request: TriageConsoleNotificationsRequest): void {
    const transport = this.transport;
    if (transport?.triageConsoleNotifications === undefined) {
      return;
    }
    if (
      request.notificationIds !== undefined &&
      request.notificationIds.every((id) => this.pendingLocalIds.has(id))
    ) {
      return;
    }
    const remoteIds =
      request.notificationIds?.filter((id) => !this.pendingLocalIds.has(id));
    if (remoteIds !== undefined && remoteIds.length === 0) {
      return;
    }
    void transport
      .triageConsoleNotifications(
        remoteIds !== undefined ? { ...request, notificationIds: remoteIds } : request,
      )
      .catch(() => undefined);
  }

  private applyPubSubSnapshot(rawItems: readonly ConsoleNotificationItem[], nowMs: number): void {
    const remoteItems = rawItems
      .map((raw) => this.mergeIncomingItem(wireItemToAppNotification(raw)))
      .filter((item) => isNotificationWithinRetention(item.createdAtMs, nowMs));
    const remoteIds = new Set(remoteItems.map((item) => item.id));
    const remoteDedupeKeys = new Set(
      remoteItems
        .map((item) => item.dedupeKey)
        .filter((key): key is string => key !== undefined),
    );
    const pendingItems = this.items.filter(
      (item) =>
        this.pendingLocalIds.has(item.id) &&
        !remoteIds.has(item.id) &&
        (item.dedupeKey === undefined || !remoteDedupeKeys.has(item.dedupeKey)) &&
        isNotificationWithinRetention(item.createdAtMs, nowMs),
    );
    this.items = dedupeNotificationItems(
      [...pendingItems, ...remoteItems].sort((a, b) => b.createdAtMs - a.createdAtMs),
    ).slice(0, MAX_NOTIFICATION_HISTORY);
    this.lastSerializedJson = writePersistedNotifications(this.items);
    this.emit();
  }

  private applyPubSubCreated(rawItem: ConsoleNotificationItem | null, nowMs: number): void {
    if (rawItem === null) {
      this.emit();
      return;
    }
    const incoming = this.mergeIncomingItem(wireItemToAppNotification(rawItem));
    if (!isNotificationWithinRetention(incoming.createdAtMs, nowMs)) {
      this.emit();
      return;
    }

    if (
      this.locallyPublishedServerIds.has(incoming.id) ||
      this.items.some((existing) => existing.id === incoming.id)
    ) {
      this.items = this.items.map((existing) =>
        existing.id === incoming.id ? incoming : existing,
      );
      this.lastSerializedJson = writePersistedNotifications(this.items);
      this.emit();
      return;
    }

    const matchedOptimistic = this.items.find((existing) =>
      matchesOptimisticNotification(existing, incoming, this.pendingLocalIds),
    );
    if (matchedOptimistic !== undefined) {
      this.transferLocalTriageIntent(matchedOptimistic.id, incoming.id);
      const mergedMatched = this.mergeIncomingItem(incoming);
      this.pendingLocalIds.delete(matchedOptimistic.id);
      this.locallyPublishedServerIds.add(mergedMatched.id);
      this.rekeyToastTimer(matchedOptimistic.id, mergedMatched.id);
      this.items = this.items.map((existing) =>
        existing.id === matchedOptimistic.id ? mergedMatched : existing,
      );
      this.activeToasts = this.activeToasts
        .map((toast) => (toast.id === matchedOptimistic.id ? mergedMatched : toast))
        .filter((toast) => toast.archived !== true);
      this.lastSerializedJson = writePersistedNotifications(this.items);
      this.emit();
      return;
    }

    if (
      incoming.dedupeKey !== undefined &&
      this.items.some((existing) => existing.dedupeKey === incoming.dedupeKey)
    ) {
      this.items = this.items.map((existing) =>
        existing.dedupeKey === incoming.dedupeKey ? incoming : existing,
      );
      this.lastSerializedJson = writePersistedNotifications(this.items);
      this.emit();
      return;
    }

    const retained = this.items.filter((existing) =>
      isNotificationWithinRetention(existing.createdAtMs, nowMs),
    );
    this.items = [incoming, ...retained].slice(0, MAX_NOTIFICATION_HISTORY);
    for (const evicted of this.activeToasts.slice(MAX_VISIBLE_TOASTS - 1)) {
      this.clearToastTimer(evicted.id);
    }
    this.activeToasts = [incoming, ...this.activeToasts.slice(0, MAX_VISIBLE_TOASTS - 1)];
    this.ringBurstKey += 1;
    this.scheduleToastAutoDismiss(incoming.id, DEFAULT_TOAST_DURATION_MS);
    this.lastSerializedJson = writePersistedNotifications(this.items);
    this.emit();
  }

  public pruneExpired(nowMs: number = Date.now()): void {
    this.reconcileStorageState();
    const validItems = this.items.filter((item) =>
      isNotificationWithinRetention(item.createdAtMs, nowMs),
    );
    if (validItems.length === this.items.length) {
      return;
    }
    const validIds = new Set(validItems.map((item) => item.id));
    for (const toast of this.activeToasts) {
      if (!validIds.has(toast.id)) {
        this.clearToastTimer(toast.id);
      }
    }
    this.items = validItems;
    this.activeToasts = this.activeToasts.filter((toast) => validIds.has(toast.id));
    this.lastSerializedJson = writePersistedNotifications(this.items);
    this.emit();
  }

  public push(input: PushAppNotificationInput): AppNotificationItem | null {
    this.reconcileStorageState();
    const title = input.title.trim();
    const body = input.body.trim();
    if (title.length === 0 || body.length === 0) {
      return null;
    }

    const nowMs = Date.now();
    const createdAtMs = input.createdAtMs ?? nowMs;
    const retainedExisting = this.items.filter((existing) =>
      isNotificationWithinRetention(existing.createdAtMs, nowMs),
    );
    if (!isNotificationWithinRetention(createdAtMs, nowMs)) {
      if (retainedExisting.length !== this.items.length) {
        this.items = retainedExisting;
        this.lastSerializedJson = writePersistedNotifications(this.items);
        this.emit();
      }
      return null;
    }

    const optionalMeta = buildOptionalNotificationMeta(input);
    const existingMatch =
      optionalMeta.dedupeKey !== undefined
        ? retainedExisting.find((existing) => existing.dedupeKey === optionalMeta.dedupeKey)
        : undefined;
    if (existingMatch !== undefined) {
      return this.updateDeduplicatedItem(retainedExisting, existingMatch, title, body, input, optionalMeta);
    }

    const id = `notif-${String(nowMs)}-${String(this.nextSeq)}`;
    this.nextSeq += 1;

    const item: AppNotificationItem = {
      id,
      title,
      body,
      category: input.category ?? 'system',
      tone: input.tone ?? 'info',
      createdAtMs,
      read: false,
      nativeDelivered: input.nativeDelivered ?? false,
      ...optionalMeta,
    };

    this.items = [item, ...retainedExisting].slice(0, MAX_NOTIFICATION_HISTORY);
    for (const evicted of this.activeToasts.slice(MAX_VISIBLE_TOASTS - 1)) {
      this.clearToastTimer(evicted.id);
    }
    this.activeToasts = [item, ...this.activeToasts.slice(0, MAX_VISIBLE_TOASTS - 1)];
    this.ringBurstKey += 1;
    this.lastSerializedJson = writePersistedNotifications(this.items);

    const durationMs = input.toastDurationMs ?? DEFAULT_TOAST_DURATION_MS;
    if (durationMs > 0) {
      this.scheduleToastAutoDismiss(item.id, durationMs);
    }

    const activeTransport = this.transport;
    if (activeTransport !== null && input.deferGatewayPublish !== true) {
      this.pendingLocalIds.add(item.id);
      void this.publishToGateway(activeTransport, item);
    }

    this.emit();
    return item;
  }

  private updateDeduplicatedItem(
    retainedExisting: readonly AppNotificationItem[],
    existingMatch: AppNotificationItem,
    title: string,
    body: string,
    input: PushAppNotificationInput,
    optionalMeta: NotificationDeepLinkMeta,
  ): AppNotificationItem {
    const updatedExisting: AppNotificationItem = {
      ...existingMatch,
      title,
      body,
      category: input.category ?? existingMatch.category,
      tone: input.tone ?? existingMatch.tone,
      ...optionalMeta,
    };
    this.items = retainedExisting.map((existing) =>
      existing.id === existingMatch.id ? updatedExisting : existing,
    );
    this.lastSerializedJson = writePersistedNotifications(this.items);
    this.emit();
    return updatedExisting;
  }

  public pushIfNew(input: PushAppNotificationInput): AppNotificationItem | null {
    this.reconcileStorageState();
    const dedupeKey = normalizeOptionalString(input.dedupeKey);
    if (
      dedupeKey !== undefined &&
      this.items.some((existing) => existing.dedupeKey === dedupeKey)
    ) {
      return null;
    }
    return this.push({ ...input, deferGatewayPublish: true });
  }

  public completeDeferredPush(id: string, nativeDelivered: boolean): void {
    this.reconcileStorageState();
    const existing = this.items.find((item) => item.id === id);
    if (existing === undefined) {
      return;
    }
    const updated: AppNotificationItem = {
      ...existing,
      nativeDelivered: existing.nativeDelivered || nativeDelivered,
    };
    this.items = this.items.map((item) => (item.id === id ? updated : item));
    this.activeToasts = this.activeToasts.map((toast) => (toast.id === id ? updated : toast));
    this.lastSerializedJson = writePersistedNotifications(this.items);
    const activeTransport = this.transport;
    if (activeTransport !== null && !this.pendingLocalIds.has(id)) {
      this.pendingLocalIds.add(id);
      void this.publishToGateway(activeTransport, updated);
    }
    this.emit();
  }

  public async markRead(id: string): Promise<boolean> {
    this.reconcileStorageState();
    const target = this.items.find((item) => item.id === id && !item.read);
    if (target === undefined || this.pendingReadIds.has(id)) {
      return false;
    }
    this.localReadIntentById.set(id, true);
    const transport = this.transport;
    if (transport !== null && !this.pendingLocalIds.has(id)) {
      this.pendingReadIds.add(id);
      try {
        const response =
          target.archived === true && transport.triageConsoleNotifications !== undefined
            ? await transport.triageConsoleNotifications({
                action: 'mark_read',
                notificationIds: [id],
              })
            : await transport.markConsoleNotificationRead(id);
        if (!response.ok) {
          return false;
        }
      } catch {
        return false;
      } finally {
        this.pendingReadIds.delete(id);
      }
    }
    this.items = this.items.map((item) =>
      item.id === id && !item.read ? { ...item, read: true } : item,
    );
    this.lastSerializedJson = writePersistedNotifications(this.items);
    this.emit();
    return true;
  }

  public toggleRead(id: string): void {
    this.reconcileStorageState();
    const target = this.items.find((item) => item.id === id);
    if (target === undefined) {
      return;
    }
    if (!target.read) {
      void this.markRead(id);
      return;
    }
    this.localReadIntentById.set(id, false);
    if (target.archived === true) {
      this.localArchiveIntentById.set(id, false);
    }
    this.items = this.items.map((item) =>
      item.id === id ? { ...item, read: false, ...(item.archived === true ? { archived: false } : {}) } : item,
    );
    this.lastSerializedJson = writePersistedNotifications(this.items);
    this.dispatchGatewayTriage({ action: 'mark_unread', notificationIds: [id] });
    this.emit();
  }

  public archiveItem(id: string): void {
    this.reconcileStorageState();
    const target = this.items.find((item) => item.id === id);
    if (target === undefined || target.archived === true) {
      return;
    }
    this.localArchiveIntentById.set(id, true);
    this.localReadIntentById.set(id, true);
    this.dispatchGatewayTriage({ action: 'archive', notificationIds: [id] });
    this.clearToastTimer(id);
    this.items = this.items.map((item) =>
      item.id === id ? { ...item, read: true, archived: true } : item,
    );
    this.activeToasts = this.activeToasts.filter((toast) => toast.id !== id);
    this.lastSerializedJson = writePersistedNotifications(this.items);
    this.emit();
  }

  public unarchiveItem(id: string): void {
    this.reconcileStorageState();
    const target = this.items.find((item) => item.id === id && item.archived === true);
    if (target === undefined) {
      return;
    }
    this.localArchiveIntentById.set(id, false);
    this.localReadIntentById.set(id, target.read);
    this.items = this.items.map((item) =>
      item.id === id ? { ...item, archived: false } : item,
    );
    this.lastSerializedJson = writePersistedNotifications(this.items);
    this.dispatchUnarchiveOnGateway(id, target.read);
    this.emit();
  }

  public archiveRead(): void {
    this.reconcileStorageState();
    const targetIds = this.items
      .filter((item) => item.read && item.archived !== true)
      .map((item) => item.id);
    if (targetIds.length === 0) {
      return;
    }
    for (const id of targetIds) {
      this.localArchiveIntentById.set(id, true);
      this.localReadIntentById.set(id, true);
    }
    this.dispatchGatewayTriage({ action: 'archive', notificationIds: targetIds });
    this.items = this.items.map((item) =>
      item.read && item.archived !== true ? { ...item, archived: true } : item,
    );
    this.lastSerializedJson = writePersistedNotifications(this.items);
    this.emit();
  }

  public markAllRead(): void {
    this.reconcileStorageState();
    if (this.items.every((item) => item.read)) {
      return;
    }
    for (const item of this.items) {
      if (!item.read) {
        this.localReadIntentById.set(item.id, true);
      }
    }
    this.items = this.items.map((item) => (item.read ? item : { ...item, read: true }));
    this.lastSerializedJson = writePersistedNotifications(this.items);
    if (this.transport !== null) {
      void this.transport.markAllConsoleNotificationsRead().catch(() => undefined);
    }
    this.emit();
  }

  public async removeItem(id: string): Promise<boolean> {
    this.reconcileStorageState();
    if (this.pendingDeleteIds.has(id)) {
      return false;
    }
    const transport = this.transport;
    if (
      transport !== null &&
      !this.pendingLocalIds.has(id) &&
      this.items.some((item) => item.id === id)
    ) {
      this.pendingDeleteIds.add(id);
      try {
        const response = await transport.deleteConsoleNotification(id);
        if (!response.ok) {
          return false;
        }
      } catch {
        return false;
      } finally {
        this.pendingDeleteIds.delete(id);
      }
    }
    const nextItems = this.items.filter((item) => item.id !== id);
    const nextToasts = this.activeToasts.filter((item) => item.id !== id);
    if (nextItems.length === this.items.length && nextToasts.length === this.activeToasts.length) {
      return false;
    }
    this.pendingLocalIds.delete(id);
    this.clearToastTimer(id);
    this.items = nextItems;
    this.activeToasts = nextToasts;
    this.lastSerializedJson = writePersistedNotifications(this.items);
    this.emit();
    return true;
  }

  public clearAll(): void {
    for (const id of this.toastTimers.keys()) {
      this.clearToastTimer(id);
    }
    this.pendingLocalIds.clear();
    this.localArchiveIntentById.clear();
    this.localReadIntentById.clear();
    this.items = [];
    this.activeToasts = [];
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(NOTIFICATION_HISTORY_STORAGE_KEY);
      } catch {
        // Ignore sandboxed storage errors.
      }
    }
    this.lastSerializedJson = null;
    if (this.transport !== null) {
      void this.transport.clearConsoleNotifications().catch(() => undefined);
    }
    this.emit();
  }

  public dismissToast(id: string): void {
    const nextToasts = this.activeToasts.filter((item) => item.id !== id);
    if (nextToasts.length === this.activeToasts.length) {
      return;
    }
    this.clearToastTimer(id);
    this.activeToasts = nextToasts;
    this.emit();
  }

  public pauseToast(id: string): void {
    const timer = this.toastTimers.get(id);
    if (timer === undefined) {
      return;
    }
    clearTimeout(timer);
    this.toastTimers.delete(id);
    const startedAt = this.toastStartedAtMs.get(id) ?? Date.now();
    const initialRemaining = this.toastRemainingMs.get(id) ?? DEFAULT_TOAST_DURATION_MS;
    const elapsed = Math.max(0, Date.now() - startedAt);
    this.toastRemainingMs.set(id, Math.max(1_200, initialRemaining - elapsed));
  }

  public resumeToast(id: string): void {
    if (this.toastTimers.has(id) || !this.activeToasts.some((item) => item.id === id)) {
      return;
    }
    const remaining = this.toastRemainingMs.get(id) ?? 2_000;
    this.scheduleToastAutoDismiss(id, remaining);
  }

  private async publishToGateway(
    transport: NotificationPubSubTransport,
    localItem: AppNotificationItem,
  ): Promise<void> {
    try {
      const serverRaw = await transport.publishConsoleNotification({
        title: localItem.title,
        body: localItem.body,
        category: localItem.category,
        tone: localItem.tone,
        nativeDelivered: localItem.nativeDelivered,
        targetSessionId: localItem.targetSessionId ?? null,
        ...(localItem.targetTurnSeq !== undefined ? { targetTurnSeq: localItem.targetTurnSeq } : {}),
        ...(localItem.epochNumber !== undefined ? { epochNumber: localItem.epochNumber } : {}),
        ...(localItem.dedupeKey !== undefined ? { dedupeKey: localItem.dedupeKey } : {}),
        ...(localItem.targetMode !== undefined ? { targetMode: localItem.targetMode } : {}),
        ...(localItem.projectId !== undefined ? { projectId: localItem.projectId } : {}),
        ...(localItem.workspaceId !== undefined ? { workspaceId: localItem.workspaceId } : {}),
        ...(localItem.entityId !== undefined ? { entityId: localItem.entityId } : {}),
        ...(localItem.nodeId !== undefined ? { nodeId: localItem.nodeId } : {}),
        ...(localItem.eventSeq !== undefined ? { eventSeq: localItem.eventSeq } : {}),
      });
      const serverItem = wireItemToAppNotification(serverRaw);
      this.transferLocalTriageIntent(localItem.id, serverItem.id);
      const mergedServerItem = this.mergeIncomingItem(serverItem);
      this.locallyPublishedServerIds.add(mergedServerItem.id);
      this.pendingLocalIds.delete(localItem.id);
      this.redisConnected = true;

      if (this.items.some((existing) => existing.id === mergedServerItem.id)) {
        // SSE `'created'` frame arrived before POST returned and already reconciled.
        this.clearToastTimer(localItem.id);
        this.items = this.items.filter((existing) => existing.id !== localItem.id);
        this.activeToasts = this.activeToasts.filter((toast) => toast.id !== localItem.id);
      } else {
        this.rekeyToastTimer(localItem.id, mergedServerItem.id);
        this.items = this.items.map((existing) =>
          existing.id === localItem.id ? mergedServerItem : existing,
        );
        this.activeToasts = this.activeToasts
          .map((toast) => (toast.id === localItem.id ? mergedServerItem : toast))
          .filter((toast) => toast.archived !== true);
      }
      if (mergedServerItem.archived === true) {
        this.dispatchGatewayTriage({ action: 'archive', notificationIds: [mergedServerItem.id] });
      } else if (mergedServerItem.read) {
        this.dispatchGatewayTriage({ action: 'mark_read', notificationIds: [mergedServerItem.id] });
      }
      this.lastSerializedJson = writePersistedNotifications(this.items);
      this.emit();
    } catch {
      this.pendingLocalIds.delete(localItem.id);
    }
  }

  private transferLocalTriageIntent(oldId: string, newId: string): void {
    if (oldId === newId) {
      return;
    }
    const archivedIntent = this.localArchiveIntentById.get(oldId);
    if (archivedIntent !== undefined) {
      this.localArchiveIntentById.delete(oldId);
      this.localArchiveIntentById.set(newId, archivedIntent);
    }
    const readIntent = this.localReadIntentById.get(oldId);
    if (readIntent !== undefined) {
      this.localReadIntentById.delete(oldId);
      this.localReadIntentById.set(newId, readIntent);
    }
  }

  private dispatchUnarchiveOnGateway(id: string, restoreRead: boolean): void {
    const transport = this.transport;
    if (transport?.triageConsoleNotifications === undefined || this.pendingLocalIds.has(id)) {
      return;
    }
    void transport
      .triageConsoleNotifications({ action: 'mark_unread', notificationIds: [id] })
      .then(() => {
        if (restoreRead && transport.triageConsoleNotifications !== undefined) {
          return transport.triageConsoleNotifications({
            action: 'mark_read',
            notificationIds: [id],
          });
        }
        return undefined;
      })
      .catch(() => undefined);
  }

  private rekeyToastTimer(oldId: string, newId: string): void {
    if (oldId === newId) {
      return;
    }
    const existingTimer = this.toastTimers.get(oldId);
    const remaining = this.toastRemainingMs.get(oldId);
    const startedAt = this.toastStartedAtMs.get(oldId);
    if (existingTimer !== undefined) {
      clearTimeout(existingTimer);
      this.toastTimers.delete(oldId);
      this.toastRemainingMs.delete(oldId);
      this.toastStartedAtMs.delete(oldId);
      const elapsed = startedAt !== undefined ? Math.max(0, Date.now() - startedAt) : 0;
      const nextDuration = Math.max(800, (remaining ?? DEFAULT_TOAST_DURATION_MS) - elapsed);
      this.scheduleToastAutoDismiss(newId, nextDuration);
      return;
    }
    if (remaining !== undefined) {
      this.toastRemainingMs.delete(oldId);
      this.toastRemainingMs.set(newId, remaining);
    }
    if (startedAt !== undefined) {
      this.toastStartedAtMs.delete(oldId);
      this.toastStartedAtMs.set(newId, startedAt);
    }
  }

  private scheduleToastAutoDismiss(id: string, durationMs: number): void {
    this.clearToastTimer(id);
    this.toastRemainingMs.set(id, durationMs);
    this.toastStartedAtMs.set(id, Date.now());
    const handle = setTimeout(() => {
      this.dismissToast(id);
    }, durationMs);
    this.toastTimers.set(id, handle);
  }

  private clearToastTimer(id: string): void {
    const existing = this.toastTimers.get(id);
    if (existing !== undefined) {
      clearTimeout(existing);
      this.toastTimers.delete(id);
    }
    this.toastRemainingMs.delete(id);
    this.toastStartedAtMs.delete(id);
  }

  private reconcileStorageState(): void {
    if (typeof window === 'undefined') {
      return;
    }
    const currentRaw = readRawNotificationStorageValue();
    if (currentRaw === this.lastSerializedJson) {
      return;
    }
    for (const id of this.toastTimers.keys()) {
      this.clearToastTimer(id);
    }
    this.pendingLocalIds.clear();
    const loaded = readPersistedNotifications();
    this.items = loaded.items;
    this.activeToasts = [];
    this.lastSerializedJson = loaded.rawAfterPrune;
    this.snapshot = this.computeSnapshot();
  }

  private computeSnapshot(): NotificationCenterSnapshot {
    return {
      items: this.items,
      unreadCount: this.items.reduce(
        (acc, item) => acc + (!item.read && item.archived !== true ? 1 : 0),
        0,
      ),
      activeToasts: this.activeToasts,
      ringBurstKey: this.ringBurstKey,
      redisConnected: this.redisConnected,
      pubsubChannel: this.pubsubChannel,
    };
  }

  private emit(): void {
    this.snapshot = this.computeSnapshot();
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const defaultNotificationCenterStore = new NotificationCenterStore();

export function useNotificationCenter(
  store: NotificationCenterStore = defaultNotificationCenterStore,
): NotificationCenterSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
