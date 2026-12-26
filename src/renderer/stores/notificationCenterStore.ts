/** Notification center store backed by Gateway Redis Pub/Sub SSE and bounded localStorage fallback. */

import { useSyncExternalStore } from 'react';
import type {
  ConsoleNotificationItem,
  ConsoleNotificationPubSubEvent,
} from '../api/types';
import {
  DEFAULT_TOAST_DURATION_MS,
  LocalTriageIntentTracker,
  MAX_VISIBLE_TOASTS,
  NOTIFICATION_REDIS_CHANNEL,
  ToastTimerManager,
  buildPublishNotificationRequest,
  dispatchGatewayTriageRequest,
  dispatchUnarchiveGatewayRequest,
  matchesOptimisticNotification,
  normalizeOptionalString,
  prependNotificationWithToastEviction,
  reconcileSnapshotItems,
  runPubSubStreamLoop,
  sendDeleteGatewayRequest,
  sendMarkReadGatewayRequest,
  wireItemToAppNotification,
  type NotificationCenterSnapshot,
  type NotificationPubSubTransport,
  type PushAppNotificationInput,
} from './notificationCenterHelpers';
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
  type NotificationDeepLinkMeta,
} from './notificationTriageModel';

export {
  DEFAULT_TOAST_DURATION_MS,
  MAX_NOTIFICATION_HISTORY,
  MAX_VISIBLE_TOASTS,
  NOTIFICATION_HISTORY_STORAGE_KEY,
  NOTIFICATION_REDIS_CHANNEL,
  NOTIFICATION_RETENTION_DAYS,
  NOTIFICATION_RETENTION_MS,
  isNotificationWithinRetention,
};
export type {
  AppNotificationCategory,
  AppNotificationItem,
  AppNotificationTone,
  NotificationCenterSnapshot,
  NotificationPubSubTransport,
  PushAppNotificationInput,
};

export class NotificationCenterStore {
  private items: readonly AppNotificationItem[];
  private activeToasts: readonly AppNotificationItem[] = [];
  private ringBurstKey = 0;
  private nextSeq = 1;
  private lastServerRevision = 0;
  private redisConnected = false;
  private lastSyncError: string | null = null;
  private readonly pubsubChannel = NOTIFICATION_REDIS_CHANNEL;
  private transport: NotificationPubSubTransport | null = null;
  private activePubSubController: AbortController | null = null;
  private lastSerializedJson: string | null;
  private snapshot: NotificationCenterSnapshot;
  private readonly listeners = new Set<() => void>();
  private readonly toastTimers = new ToastTimerManager();
  private readonly pendingLocalIds = new Set<string>();
  private readonly locallyPublishedServerIds = new Set<string>();
  private readonly pendingReadIds = new Set<string>();
  private readonly pendingDeleteIds = new Set<string>();
  private readonly triageIntents = new LocalTriageIntentTracker();

  private readonly handleToastExpire = (toastId: string): void => {
    this.dismissToast(toastId);
  };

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

  /** Connects to Gateway's notification SSE stream and HTTP endpoints until cleanup runs. */
  public connectPubSub(transport: NotificationPubSubTransport): () => void {
    this.activePubSubController?.abort();
    this.transport = transport;
    const controller = new AbortController();
    this.activePubSubController = controller;

    void runPubSubStreamLoop(
      transport,
      controller.signal,
      (event) => {
        this.applyPubSubEvent(event);
      },
      () => {
        if (this.redisConnected) {
          this.redisConnected = false;
          this.emit();
        }
      },
    );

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
    if (!this.advanceServerRevision(event)) {
      return;
    }

    switch (event.kind) {
      case 'snapshot':
        this.applyPubSubSnapshot(event.items, nowMs);
        return;
      case 'created':
        this.applyPubSubCreated(event.item, nowMs);
        return;
      case 'updated':
        this.applyPubSubUpdated(event.item);
        return;
      case 'read_all':
        this.items = this.items.map((existing) =>
          existing.read ? existing : { ...existing, read: true },
        );
        this.persistAndEmit();
        return;
      case 'deleted':
        this.applyPubSubDeleted(event.deletedId);
        return;
      case 'cleared':
        this.clearLocalState();
        this.persistAndEmit();
        return;
    }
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
      this.commitPrunedItems(retainedExisting);
      return null;
    }

    const optionalMeta = extractNotificationDeepLinkMeta(input);
    const existingMatch =
      optionalMeta.dedupeKey !== undefined
        ? retainedExisting.find((existing) => existing.dedupeKey === optionalMeta.dedupeKey)
        : undefined;
    if (existingMatch !== undefined) {
      return this.updateDeduplicatedItem(
        retainedExisting,
        existingMatch,
        title,
        body,
        input,
        optionalMeta,
      );
    }

    const item = this.createLocalItem(title, body, createdAtMs, input, optionalMeta);
    this.enqueueLocalItem(retainedExisting, item, input.toastDurationMs);
    this.maybePublishLocalItem(item, input.deferGatewayPublish);
    this.emit();
    return item;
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
    this.triageIntents.setRead(id, true);
    const ok = await sendMarkReadGatewayRequest(
      this.transport,
      this.pendingLocalIds,
      this.pendingReadIds,
      target,
    );
    if (!ok) {
      return false;
    }
    this.items = this.items.map((item) =>
      item.id === id && !item.read ? { ...item, read: true } : item,
    );
    this.persistAndEmit();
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
    this.triageIntents.setRead(id, false);
    if (target.archived === true) {
      this.triageIntents.setArchived(id, false, false);
    }
    this.items = this.items.map((item) =>
      item.id === id
        ? { ...item, read: false, ...(item.archived === true ? { archived: false } : {}) }
        : item,
    );
    this.lastSerializedJson = writePersistedNotifications(this.items);
    dispatchGatewayTriageRequest(
      this.transport,
      this.pendingLocalIds,
      {
        action: 'mark_unread',
        notificationIds: [id],
      },
      this.recordSyncError,
    );
    this.emit();
  }

  public archiveItem(id: string): void {
    this.reconcileStorageState();
    const target = this.items.find((item) => item.id === id);
    if (target === undefined || target.archived === true) {
      return;
    }
    this.triageIntents.setArchived(id, true, true);
    dispatchGatewayTriageRequest(
      this.transport,
      this.pendingLocalIds,
      {
        action: 'archive',
        notificationIds: [id],
      },
      this.recordSyncError,
    );
    this.toastTimers.clear(id);
    this.items = this.items.map((item) =>
      item.id === id ? { ...item, read: true, archived: true } : item,
    );
    this.activeToasts = this.activeToasts.filter((toast) => toast.id !== id);
    this.persistAndEmit();
  }

  public unarchiveItem(id: string): void {
    this.reconcileStorageState();
    const target = this.items.find((item) => item.id === id && item.archived === true);
    if (target === undefined) {
      return;
    }
    this.triageIntents.setArchived(id, false, target.read);
    this.items = this.items.map((item) =>
      item.id === id ? { ...item, archived: false } : item,
    );
    this.lastSerializedJson = writePersistedNotifications(this.items);
    dispatchUnarchiveGatewayRequest(
      this.transport,
      this.pendingLocalIds,
      id,
      target.read,
      this.recordSyncError,
    );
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
    this.triageIntents.setArchivedMany(targetIds);
    dispatchGatewayTriageRequest(
      this.transport,
      this.pendingLocalIds,
      {
        action: 'archive',
        notificationIds: targetIds,
      },
      this.recordSyncError,
    );
    this.items = this.items.map((item) =>
      item.read && item.archived !== true ? { ...item, archived: true } : item,
    );
    this.persistAndEmit();
  }

  public markAllRead(): void {
    this.reconcileStorageState();
    if (this.items.every((item) => item.read)) {
      return;
    }
    for (const item of this.items) {
      if (!item.read) {
        this.triageIntents.setRead(item.id, true);
      }
    }
    this.items = this.items.map((item) => (item.read ? item : { ...item, read: true }));
    this.lastSerializedJson = writePersistedNotifications(this.items);
    if (this.transport !== null) {
      void this.transport.markAllConsoleNotificationsRead().catch((err: unknown) => {
        this.recordSyncError(err instanceof Error ? err.message : 'Mark-all-read sync failed');
      });
    }
    this.emit();
  }

  public async removeItem(id: string): Promise<boolean> {
    this.reconcileStorageState();
    if (this.pendingDeleteIds.has(id)) {
      return false;
    }
    const ok = await sendDeleteGatewayRequest(
      this.transport,
      this.pendingLocalIds,
      this.pendingDeleteIds,
      this.items,
      id,
    );
    if (!ok) {
      return false;
    }
    const nextItems = this.items.filter((item) => item.id !== id);
    const nextToasts = this.activeToasts.filter((item) => item.id !== id);
    if (nextItems.length === this.items.length && nextToasts.length === this.activeToasts.length) {
      return false;
    }
    this.pendingLocalIds.delete(id);
    this.toastTimers.clear(id);
    this.items = nextItems;
    this.activeToasts = nextToasts;
    this.persistAndEmit();
    return true;
  }

  public clearAll(): void {
    this.clearLocalState();
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(NOTIFICATION_HISTORY_STORAGE_KEY);
      } catch {
        // Ignore sandboxed storage errors.
      }
    }
    this.lastSerializedJson = null;
    if (this.transport !== null) {
      void this.transport.clearConsoleNotifications().catch((err: unknown) => {
        this.recordSyncError(err instanceof Error ? err.message : 'Clear notifications sync failed');
      });
    }
    this.emit();
  }

  public dismissToast(id: string): void {
    const nextToasts = this.activeToasts.filter((item) => item.id !== id);
    if (nextToasts.length === this.activeToasts.length) {
      return;
    }
    this.toastTimers.clear(id);
    this.activeToasts = nextToasts;
    this.emit();
  }

  public pauseToast(id: string): void {
    this.toastTimers.pause(id);
  }

  public resumeToast(id: string): void {
    if (!this.activeToasts.some((item) => item.id === id)) {
      return;
    }
    this.toastTimers.resume(id, this.handleToastExpire);
  }

  private advanceServerRevision(event: ConsoleNotificationPubSubEvent): boolean {
    if (event.kind === 'snapshot') {
      this.lastServerRevision = event.revision;
      return true;
    }
    if (event.revision !== this.lastServerRevision + 1) {
      return false;
    }
    this.lastServerRevision = event.revision;
    return true;
  }

  private clearLocalState(): void {
    this.toastTimers.clearAll();
    this.pendingLocalIds.clear();
    this.triageIntents.clear();
    this.items = [];
    this.activeToasts = [];
  }

  private mergeIncomingItem(item: AppNotificationItem): AppNotificationItem {
    return this.triageIntents.merge(item);
  }

  private applyPubSubSnapshot(rawItems: readonly ConsoleNotificationItem[], nowMs: number): void {
    this.items = reconcileSnapshotItems(
      this.items,
      rawItems,
      this.pendingLocalIds,
      (item) => this.mergeIncomingItem(item),
      nowMs,
      MAX_NOTIFICATION_HISTORY,
    );
    this.persistAndEmit();
  }

  private applyPubSubUpdated(rawItem: ConsoleNotificationItem | null): void {
    if (rawItem === null) {
      this.emit();
      return;
    }
    const updated = this.mergeIncomingItem(wireItemToAppNotification(rawItem));
    this.items = this.items.map((existing) => (existing.id === updated.id ? updated : existing));
    this.activeToasts = this.activeToasts
      .map((toast) => (toast.id === updated.id ? updated : toast))
      .filter((toast) => toast.archived !== true);
    this.persistAndEmit();
  }

  private applyPubSubDeleted(deletedId: string | null): void {
    if (deletedId === null || deletedId.length === 0) {
      this.emit();
      return;
    }
    this.toastTimers.clear(deletedId);
    this.items = this.items.filter((existing) => existing.id !== deletedId);
    this.activeToasts = this.activeToasts.filter((toast) => toast.id !== deletedId);
    this.persistAndEmit();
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
    if (this.tryReplaceExistingCreatedItem(incoming)) {
      return;
    }
    const retained = this.items.filter((existing) =>
      isNotificationWithinRetention(existing.createdAtMs, nowMs),
    );
    this.enqueueLocalItem(retained, incoming, DEFAULT_TOAST_DURATION_MS);
    this.emit();
  }

  private tryReplaceExistingCreatedItem(incoming: AppNotificationItem): boolean {
    if (
      this.locallyPublishedServerIds.has(incoming.id) ||
      this.items.some((existing) => existing.id === incoming.id)
    ) {
      this.items = this.items.map((existing) => (existing.id === incoming.id ? incoming : existing));
      this.persistAndEmit();
      return true;
    }
    const matchedOptimistic = this.items.find((existing) =>
      matchesOptimisticNotification(existing, incoming, this.pendingLocalIds),
    );
    if (matchedOptimistic !== undefined) {
      this.reconcileOptimisticMatch(matchedOptimistic.id, incoming);
      return true;
    }
    if (
      incoming.dedupeKey !== undefined &&
      this.items.some((existing) => existing.dedupeKey === incoming.dedupeKey)
    ) {
      this.items = this.items.map((existing) =>
        existing.dedupeKey === incoming.dedupeKey ? incoming : existing,
      );
      this.persistAndEmit();
      return true;
    }
    return false;
  }

  private reconcileOptimisticMatch(oldId: string, incoming: AppNotificationItem): void {
    this.triageIntents.transfer(oldId, incoming.id);
    const mergedMatched = this.mergeIncomingItem(incoming);
    this.pendingLocalIds.delete(oldId);
    this.locallyPublishedServerIds.add(mergedMatched.id);
    this.toastTimers.rekey(oldId, mergedMatched.id, this.handleToastExpire);
    this.items = this.items.map((existing) => (existing.id === oldId ? mergedMatched : existing));
    this.activeToasts = this.activeToasts
      .map((toast) => (toast.id === oldId ? mergedMatched : toast))
      .filter((toast) => toast.archived !== true);
    this.persistAndEmit();
  }

  private commitPrunedItems(retainedExisting: readonly AppNotificationItem[]): void {
    if (retainedExisting.length !== this.items.length) {
      this.items = retainedExisting;
      this.persistAndEmit();
    }
  }

  private createLocalItem(
    title: string,
    body: string,
    createdAtMs: number,
    input: PushAppNotificationInput,
    optionalMeta: NotificationDeepLinkMeta,
  ): AppNotificationItem {
    const id = `notif-${String(Date.now())}-${String(this.nextSeq)}`;
    this.nextSeq += 1;
    return {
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
  }

  private enqueueLocalItem(
    retainedItems: readonly AppNotificationItem[],
    item: AppNotificationItem,
    toastDurationMs: number | undefined,
  ): void {
    const next = prependNotificationWithToastEviction(
      retainedItems,
      this.activeToasts,
      item,
      MAX_NOTIFICATION_HISTORY,
    );
    for (const evictedId of next.evictedToastIds) {
      this.toastTimers.clear(evictedId);
    }
    this.items = next.items;
    this.activeToasts = next.activeToasts;
    this.ringBurstKey += 1;
    this.lastSerializedJson = writePersistedNotifications(this.items);
    const durationMs = toastDurationMs ?? DEFAULT_TOAST_DURATION_MS;
    if (durationMs > 0) {
      this.toastTimers.schedule(item.id, durationMs, this.handleToastExpire);
    }
  }

  private maybePublishLocalItem(item: AppNotificationItem, deferGatewayPublish?: boolean): void {
    const activeTransport = this.transport;
    if (activeTransport !== null && deferGatewayPublish !== true) {
      this.pendingLocalIds.add(item.id);
      void this.publishToGateway(activeTransport, item);
    }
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
    this.persistAndEmit();
    return updatedExisting;
  }

  private async publishToGateway(
    transport: NotificationPubSubTransport,
    localItem: AppNotificationItem,
  ): Promise<void> {
    try {
      const serverRaw = await transport.publishConsoleNotification(
        buildPublishNotificationRequest(localItem),
      );
      this.reconcilePublishedServerItem(localItem.id, wireItemToAppNotification(serverRaw));
    } catch (err: unknown) {
      this.pendingLocalIds.delete(localItem.id);
      this.recordSyncError(err instanceof Error ? err.message : 'Notification publish failed');
    }
  }

  private reconcilePublishedServerItem(localId: string, serverItem: AppNotificationItem): void {
    this.triageIntents.transfer(localId, serverItem.id);
    const mergedServerItem = this.mergeIncomingItem(serverItem);
    this.locallyPublishedServerIds.add(mergedServerItem.id);
    this.pendingLocalIds.delete(localId);
    this.redisConnected = true;

    if (this.items.some((existing) => existing.id === mergedServerItem.id)) {
      // SSE `'created'` frame arrived before POST returned and already reconciled.
      this.toastTimers.clear(localId);
      this.items = this.items.filter((existing) => existing.id !== localId);
      this.activeToasts = this.activeToasts.filter((toast) => toast.id !== localId);
    } else {
      this.toastTimers.rekey(localId, mergedServerItem.id, this.handleToastExpire);
      this.items = this.items.map((existing) =>
        existing.id === localId ? mergedServerItem : existing,
      );
      this.activeToasts = this.activeToasts
        .map((toast) => (toast.id === localId ? mergedServerItem : toast))
        .filter((toast) => toast.archived !== true);
    }
    if (mergedServerItem.archived === true) {
      dispatchGatewayTriageRequest(this.transport, this.pendingLocalIds, {
        action: 'archive',
        notificationIds: [mergedServerItem.id],
      });
    } else if (mergedServerItem.read) {
      dispatchGatewayTriageRequest(
        this.transport,
        this.pendingLocalIds,
        {
          action: 'mark_read',
          notificationIds: [mergedServerItem.id],
        },
        this.recordSyncError,
      );
    }
    this.persistAndEmit();
  }

  private reconcileStorageState(): void {
    if (typeof window === 'undefined') {
      return;
    }
    const currentRaw = readRawNotificationStorageValue();
    if (currentRaw === this.lastSerializedJson) {
      return;
    }
    this.toastTimers.clearAll();
    this.pendingLocalIds.clear();
    const loaded = readPersistedNotifications();
    this.items = loaded.items;
    this.activeToasts = [];
    this.lastSerializedJson = loaded.rawAfterPrune;
    this.snapshot = this.computeSnapshot();
  }

  private persistAndEmit(): void {
    this.lastSerializedJson = writePersistedNotifications(this.items);
    this.emit();
  }

  private readonly recordSyncError = (message: string): void => {
    if (this.lastSyncError !== message) {
      this.lastSyncError = message;
      this.emit();
    }
  };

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
      lastSyncError: this.lastSyncError,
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
