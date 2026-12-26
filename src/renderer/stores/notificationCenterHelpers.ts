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
  isNotificationWithinRetention,
  type AppNotificationCategory,
  type AppNotificationItem,
  type AppNotificationTone,
} from './notificationStorage';
import {
  extractNotificationDeepLinkMeta,
  mergeIncomingWithLocalTriageIntent,
} from './notificationTriageModel';

export const NOTIFICATION_REDIS_CHANNEL = 'heterarchy:notifications:pubsub';
export const MAX_VISIBLE_TOASTS = 3;
export const DEFAULT_TOAST_DURATION_MS = 4_800;
const OPTIMISTIC_CORRELATION_WINDOW_MS = 8_000;
const MIN_REMAINING_PAUSE_MS = 1_200;
const MIN_REKEY_DURATION_MS = 800;
const DEFAULT_RESUME_DURATION_MS = 2_000;
const RECONNECT_BASE_MS = 1_200;
const RECONNECT_MAX_MS = 5_000;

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
  readonly lastSyncError: string | null;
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
  triageConsoleNotifications(
    request: TriageConsoleNotificationsRequest,
    signal?: AbortSignal,
  ): Promise<ConsoleNotificationTriageResponse>;
  streamConsoleNotifications(
    onEvent: (event: ConsoleNotificationPubSubEvent) => void,
    signal?: AbortSignal,
  ): Promise<void>;
}

export function normalizeOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function dedupeNotificationItems(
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

export function matchesOptimisticNotification(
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

export function wireItemToAppNotification(raw: ConsoleNotificationItem): AppNotificationItem {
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

export function buildPublishNotificationRequest(
  localItem: AppNotificationItem,
): PublishConsoleNotificationRequest {
  return {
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
  };
}

export function reconcileSnapshotItems(
  currentItems: readonly AppNotificationItem[],
  rawItems: readonly ConsoleNotificationItem[],
  pendingLocalIds: ReadonlySet<string>,
  mergeItem: (item: AppNotificationItem) => AppNotificationItem,
  nowMs: number,
  maxHistory: number,
): readonly AppNotificationItem[] {
  const remoteItems = rawItems
    .map((raw) => mergeItem(wireItemToAppNotification(raw)))
    .filter((item) => isNotificationWithinRetention(item.createdAtMs, nowMs));
  const remoteIds = new Set(remoteItems.map((item) => item.id));
  const remoteDedupeKeys = new Set(
    remoteItems
      .map((item) => item.dedupeKey)
      .filter((key): key is string => key !== undefined),
  );
  const pendingItems = currentItems.filter(
    (item) =>
      pendingLocalIds.has(item.id) &&
      !remoteIds.has(item.id) &&
      (item.dedupeKey === undefined || !remoteDedupeKeys.has(item.dedupeKey)) &&
      isNotificationWithinRetention(item.createdAtMs, nowMs),
  );
  return dedupeNotificationItems(
    [...pendingItems, ...remoteItems].sort((a, b) => b.createdAtMs - a.createdAtMs),
  ).slice(0, maxHistory);
}

export function prependNotificationWithToastEviction(
  retainedItems: readonly AppNotificationItem[],
  activeToasts: readonly AppNotificationItem[],
  incoming: AppNotificationItem,
  maxHistory: number,
): {
  readonly items: readonly AppNotificationItem[];
  readonly activeToasts: readonly AppNotificationItem[];
  readonly evictedToastIds: readonly string[];
} {
  const evictedToastIds = activeToasts.slice(MAX_VISIBLE_TOASTS - 1).map((toast) => toast.id);
  return {
    items: [incoming, ...retainedItems].slice(0, maxHistory),
    activeToasts: [incoming, ...activeToasts.slice(0, MAX_VISIBLE_TOASTS - 1)],
    evictedToastIds,
  };
}

function waitForReconnectBackoff(backoffMs: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      resolve();
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, backoffMs);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function runPubSubStreamLoop(
  transport: Pick<NotificationPubSubTransport, 'streamConsoleNotifications'>,
  signal: AbortSignal,
  onEvent: (event: ConsoleNotificationPubSubEvent) => void,
  onDisconnect: () => void,
): Promise<void> {
  const isAborted = (): boolean => signal.aborted;
  let attempt = 0;
  while (!isAborted()) {
    const delivery = { received: false };
    try {
      await transport.streamConsoleNotifications((event) => {
        if (!isAborted()) {
          delivery.received = true;
          attempt = 0;
          onEvent(event);
        }
      }, signal);
      attempt = delivery.received ? 0 : attempt + 1;
    } catch {
      if (isAborted()) {
        break;
      }
      onDisconnect();
      attempt += 1;
    }

    if (isAborted()) {
      break;
    }
    const backoffMs = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * Math.max(1, attempt));
    await waitForReconnectBackoff(backoffMs, signal);
  }
}

export function dispatchGatewayTriageRequest(
  transport: NotificationPubSubTransport | null,
  pendingLocalIds: ReadonlySet<string>,
  request: TriageConsoleNotificationsRequest,
  onSyncError?: (message: string) => void,
): void {
  if (transport === null) {
    return;
  }
  const remoteIds = request.notificationIds?.filter((id) => !pendingLocalIds.has(id));
  if (remoteIds !== undefined && remoteIds.length === 0) {
    return;
  }
  void transport
    .triageConsoleNotifications(
      remoteIds !== undefined ? { ...request, notificationIds: remoteIds } : request,
    )
    .catch((err: unknown) => {
      onSyncError?.(err instanceof Error ? err.message : 'Notification triage sync failed');
    });
}

export function dispatchUnarchiveGatewayRequest(
  transport: NotificationPubSubTransport | null,
  pendingLocalIds: ReadonlySet<string>,
  id: string,
  restoreRead: boolean,
  onSyncError?: (message: string) => void,
): void {
  if (transport === null || pendingLocalIds.has(id)) {
    return;
  }
  void transport
    .triageConsoleNotifications({ action: 'mark_unread', notificationIds: [id] })
    .then(() =>
      restoreRead
        ? transport.triageConsoleNotifications({ action: 'mark_read', notificationIds: [id] })
        : undefined,
    )
    .catch((err: unknown) => {
      onSyncError?.(err instanceof Error ? err.message : 'Notification unarchive sync failed');
    });
}

export async function sendMarkReadGatewayRequest(
  transport: NotificationPubSubTransport | null,
  pendingLocalIds: ReadonlySet<string>,
  pendingReadIds: Set<string>,
  target: AppNotificationItem,
): Promise<boolean> {
  if (transport === null || pendingLocalIds.has(target.id)) {
    return true;
  }
  pendingReadIds.add(target.id);
  try {
    const response =
      target.archived === true
        ? await transport.triageConsoleNotifications({
            action: 'mark_read',
            notificationIds: [target.id],
          })
        : await transport.markConsoleNotificationRead(target.id);
    return response.ok;
  } catch {
    return false;
  } finally {
    pendingReadIds.delete(target.id);
  }
}

export async function sendDeleteGatewayRequest(
  transport: NotificationPubSubTransport | null,
  pendingLocalIds: ReadonlySet<string>,
  pendingDeleteIds: Set<string>,
  items: readonly AppNotificationItem[],
  id: string,
): Promise<boolean> {
  if (
    transport === null ||
    pendingLocalIds.has(id) ||
    !items.some((item) => item.id === id)
  ) {
    return true;
  }
  pendingDeleteIds.add(id);
  try {
    const response = await transport.deleteConsoleNotification(id);
    return response.ok;
  } catch {
    return false;
  } finally {
    pendingDeleteIds.delete(id);
  }
}

export class LocalTriageIntentTracker {
  private readonly archiveIntentById = new Map<string, boolean>();
  private readonly readIntentById = new Map<string, boolean>();

  public merge(item: AppNotificationItem): AppNotificationItem {
    return mergeIncomingWithLocalTriageIntent(item, this.archiveIntentById, this.readIntentById);
  }

  public setRead(id: string, read: boolean): void {
    this.readIntentById.set(id, read);
  }

  public setArchived(id: string, archived: boolean, read: boolean): void {
    this.archiveIntentById.set(id, archived);
    this.readIntentById.set(id, read);
  }

  public setArchivedMany(ids: readonly string[]): void {
    for (const id of ids) {
      this.setArchived(id, true, true);
    }
  }

  public transfer(oldId: string, newId: string): void {
    if (oldId === newId) {
      return;
    }
    transferMapEntry(this.archiveIntentById, oldId, newId);
    transferMapEntry(this.readIntentById, oldId, newId);
  }

  public clear(): void {
    this.archiveIntentById.clear();
    this.readIntentById.clear();
  }
}

export function transferMapEntry<T>(map: Map<string, T>, oldId: string, newId: string): void {
  const value = map.get(oldId);
  if (value !== undefined) {
    map.delete(oldId);
    map.set(newId, value);
  }
}

export class ToastTimerManager {
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly remainingMs = new Map<string, number>();
  private readonly startedAtMs = new Map<string, number>();

  public has(id: string): boolean {
    return this.timers.has(id);
  }

  public schedule(id: string, durationMs: number, onExpire: (toastId: string) => void): void {
    this.clear(id);
    this.remainingMs.set(id, durationMs);
    this.startedAtMs.set(id, Date.now());
    const handle = setTimeout(() => {
      onExpire(id);
    }, durationMs);
    this.timers.set(id, handle);
  }

  public clear(id: string): void {
    const existing = this.timers.get(id);
    if (existing !== undefined) {
      clearTimeout(existing);
      this.timers.delete(id);
    }
    this.remainingMs.delete(id);
    this.startedAtMs.delete(id);
  }

  public clearAll(): void {
    for (const id of this.timers.keys()) {
      this.clear(id);
    }
  }

  public pause(id: string): void {
    const timer = this.timers.get(id);
    if (timer === undefined) {
      return;
    }
    clearTimeout(timer);
    this.timers.delete(id);
    const startedAt = this.startedAtMs.get(id) ?? Date.now();
    const initialRemaining = this.remainingMs.get(id) ?? DEFAULT_TOAST_DURATION_MS;
    const elapsed = Math.max(0, Date.now() - startedAt);
    this.remainingMs.set(id, Math.max(MIN_REMAINING_PAUSE_MS, initialRemaining - elapsed));
  }

  public resume(id: string, onExpire: (toastId: string) => void): void {
    if (this.timers.has(id)) {
      return;
    }
    const remaining = this.remainingMs.get(id) ?? DEFAULT_RESUME_DURATION_MS;
    this.schedule(id, remaining, onExpire);
  }

  public rekey(oldId: string, newId: string, onExpire: (toastId: string) => void): void {
    if (oldId === newId) {
      return;
    }
    const existingTimer = this.timers.get(oldId);
    const remaining = this.remainingMs.get(oldId);
    const startedAt = this.startedAtMs.get(oldId);
    if (existingTimer !== undefined) {
      clearTimeout(existingTimer);
      this.timers.delete(oldId);
      this.remainingMs.delete(oldId);
      this.startedAtMs.delete(oldId);
      const elapsed = startedAt !== undefined ? Math.max(0, Date.now() - startedAt) : 0;
      const nextDuration = Math.max(
        MIN_REKEY_DURATION_MS,
        (remaining ?? DEFAULT_TOAST_DURATION_MS) - elapsed,
      );
      this.schedule(newId, nextDuration, onExpire);
      return;
    }
    transferMapEntry(this.remainingMs, oldId, newId);
    transferMapEntry(this.startedAtMs, oldId, newId);
  }
}
