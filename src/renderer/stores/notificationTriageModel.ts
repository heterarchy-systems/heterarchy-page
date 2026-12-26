import type {
  ConsoleNotificationCategory,
  ConsoleNotificationTargetMode,
} from '../api/notificationTypes';

export type NotificationTriageTab =
  | 'all'
  | 'unread'
  | 'execution'
  | 'discussion'
  | 'schedule'
  | 'system';

export const NOTIFICATION_TRIAGE_TABS: readonly NotificationTriageTab[] = [
  'all',
  'unread',
  'execution',
  'discussion',
  'schedule',
  'system',
];

export interface NotificationDeepLinkMeta {
  readonly targetSessionId?: string | undefined;
  readonly targetTurnSeq?: number | undefined;
  readonly epochNumber?: number | undefined;
  readonly dedupeKey?: string | undefined;
  readonly targetMode?: ConsoleNotificationTargetMode | undefined;
  readonly projectId?: string | undefined;
  readonly workspaceId?: string | undefined;
  readonly entityId?: string | undefined;
  readonly nodeId?: string | undefined;
  readonly eventSeq?: number | undefined;
  readonly archived?: boolean | undefined;
}

export interface NotificationTriageItemLike extends NotificationDeepLinkMeta {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly category: ConsoleNotificationCategory;
  readonly read: boolean;
}

export type CanonicalNotificationJumpMode =
  | 'executions'
  | 'discussion'
  | 'scheduled'
  | 'chat'
  | 'inbox'
  | 'home';

function normalizePositiveInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : undefined;
}

function normalizeTargetMode(value: unknown): CanonicalNotificationJumpMode | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  switch (value) {
    case 'executions':
    case 'dag':
      return 'executions';
    case 'discussion':
      return 'discussion';
    case 'scheduled':
    case 'schedule':
      return 'scheduled';
    case 'chat':
      return 'chat';
    case 'inbox':
    case 'decision':
      return 'inbox';
    case 'home':
    case 'organization':
      return 'home';
    default:
      return undefined;
  }
}

export function normalizeOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function extractNotificationDeepLinkMeta(input: {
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
  const targetSessionId = normalizeOptionalString(input.targetSessionId);
  const targetTurnSeq = normalizePositiveInt(input.targetTurnSeq);
  const epochNumber = normalizePositiveInt(input.epochNumber);
  const dedupeKey = normalizeOptionalString(input.dedupeKey);
  const targetMode = normalizeTargetMode(input.targetMode);
  const projectId = normalizeOptionalString(input.projectId);
  const workspaceId = normalizeOptionalString(input.workspaceId);
  const entityId = normalizeOptionalString(input.entityId);
  const nodeId = normalizeOptionalString(input.nodeId);
  const eventSeq = normalizePositiveInt(input.eventSeq);
  const archived = input.archived === true ? true : undefined;
  return {
    ...(targetSessionId !== undefined ? { targetSessionId } : {}),
    ...(targetTurnSeq !== undefined ? { targetTurnSeq } : {}),
    ...(epochNumber !== undefined ? { epochNumber } : {}),
    ...(dedupeKey !== undefined ? { dedupeKey } : {}),
    ...(targetMode !== undefined ? { targetMode } : {}),
    ...(projectId !== undefined ? { projectId } : {}),
    ...(workspaceId !== undefined ? { workspaceId } : {}),
    ...(entityId !== undefined ? { entityId } : {}),
    ...(nodeId !== undefined ? { nodeId } : {}),
    ...(eventSeq !== undefined ? { eventSeq } : {}),
    ...(archived !== undefined ? { archived } : {}),
  };
}

export function isExecutionNotification(item: Pick<NotificationTriageItemLike, 'category' | 'targetMode'>): boolean {
  return (
    item.category === 'execution' ||
    item.category === 'dag' ||
    item.category === 'plan' ||
    item.category === 'test' ||
    item.targetMode === 'executions' ||
    item.targetMode === 'dag'
  );
}

export function isDiscussionNotification(item: Pick<NotificationTriageItemLike, 'category' | 'targetMode'>): boolean {
  return item.category === 'discussion' || item.category === 'adr' || item.targetMode === 'discussion';
}

export function isScheduleNotification(item: Pick<NotificationTriageItemLike, 'category' | 'targetMode'>): boolean {
  return (
    item.category === 'schedule' ||
    item.targetMode === 'scheduled' ||
    item.targetMode === 'schedule'
  );
}

export function matchesNotificationTriageTab(
  item: NotificationTriageItemLike,
  tab: NotificationTriageTab,
): boolean {
  switch (tab) {
    case 'all':
      return true;
    case 'unread':
      return !item.read;
    case 'execution':
      return isExecutionNotification(item);
    case 'discussion':
      return isDiscussionNotification(item);
    case 'schedule':
      return isScheduleNotification(item);
    case 'system':
      return item.category === 'system' && item.targetMode !== 'scheduled';
  }
}

export interface NotificationTriageFilter {
  readonly tab: NotificationTriageTab;
  readonly query: string;
  readonly showArchived: boolean;
  readonly workspaceOnly: boolean;
  readonly activeWorkspaceId: string | null;
  readonly activeProjectId: string | null;
}

function matchesWorkspaceFilter(
  item: NotificationTriageItemLike,
  activeWorkspaceId: string | null,
  activeProjectId: string | null,
): boolean {
  if (activeWorkspaceId === null && activeProjectId === null) {
    return true;
  }
  const targets = [activeWorkspaceId, activeProjectId]
    .filter((v): v is string => v !== null && v.length > 0)
    .map((v) => v.toLowerCase());
  const itemScope = [item.workspaceId, item.projectId]
    .filter((v): v is string => v !== undefined && v.length > 0)
    .map((v) => v.toLowerCase());
  if (itemScope.length === 0) {
    return false;
  }
  return itemScope.some((scope) => targets.includes(scope));
}

export function filterNotificationsForTriage<T extends NotificationTriageItemLike>(
  items: readonly T[],
  filter: NotificationTriageFilter,
): readonly T[] {
  const normalizedQuery = filter.query.trim().toLowerCase();
  return items.filter((item) => {
    const isArchived = item.archived === true;
    if (filter.showArchived ? !isArchived : isArchived) {
      return false;
    }
    if (!matchesNotificationTriageTab(item, filter.tab)) {
      return false;
    }
    if (
      filter.workspaceOnly &&
      !matchesWorkspaceFilter(item, filter.activeWorkspaceId, filter.activeProjectId)
    ) {
      return false;
    }
    if (normalizedQuery.length === 0) {
      return true;
    }
    return `${item.title} ${item.body} ${item.category} ${item.entityId ?? ''} ${item.nodeId ?? ''}`
      .toLowerCase()
      .includes(normalizedQuery);
  });
}

export interface ResolvedNotificationJumpTarget {
  readonly mode: CanonicalNotificationJumpMode;
  readonly projectId: string | null;
  readonly workspaceId: string | null;
  readonly entityId: string | null;
  readonly sessionId: string | null;
  readonly nodeId: string | null;
  readonly eventSeq: number | null;
}

function inferTargetMode(item: NotificationTriageItemLike): CanonicalNotificationJumpMode | null {
  const explicit = normalizeTargetMode(item.targetMode);
  if (explicit !== undefined) {
    return explicit;
  }
  if (isScheduleNotification(item)) {
    return 'scheduled';
  }
  if (isDiscussionNotification(item)) {
    return item.targetSessionId !== undefined || item.entityId !== undefined ? 'discussion' : null;
  }
  if (isExecutionNotification(item)) {
    return item.entityId !== undefined || item.targetSessionId !== undefined ? 'executions' : null;
  }
  if (item.targetSessionId !== undefined || item.entityId !== undefined) {
    return 'chat';
  }
  return null;
}

export function resolveNotificationJumpTarget(
  item: NotificationTriageItemLike,
): ResolvedNotificationJumpTarget | null {
  const mode = inferTargetMode(item);
  if (mode === null) {
    return null;
  }
  const eventSeq = item.eventSeq ?? item.targetTurnSeq ?? null;
  return {
    mode,
    projectId: item.projectId ?? null,
    workspaceId: item.workspaceId ?? null,
    entityId: item.entityId ?? null,
    sessionId: item.targetSessionId ?? null,
    nodeId: item.nodeId ?? null,
    eventSeq,
  };
}

/**
 * Preserves local archive/unread triage intent across incoming SSE `UPDATED` / `SNAPSHOT`
 * payloads (including offline/legacy gateways that omit or flatten `archived`) until the
 * authoritative wire item matches the local intent.
 */
export function mergeIncomingWithLocalTriageIntent<
  T extends { readonly id: string; readonly read: boolean; readonly archived?: boolean | undefined },
>(
  incoming: T,
  archiveIntent: Map<string, boolean>,
  readIntent: Map<string, boolean>,
): T {
  const desiredArchived = archiveIntent.get(incoming.id);
  const desiredRead = readIntent.get(incoming.id);
  if (desiredArchived === undefined && desiredRead === undefined) {
    return incoming;
  }

  let nextArchived = incoming.archived;
  let archiveConfirmed = true;
  if (desiredArchived !== undefined) {
    if ((incoming.archived === true) === desiredArchived) {
      archiveIntent.delete(incoming.id);
    } else {
      nextArchived = desiredArchived;
      archiveConfirmed = false;
    }
  }

  let nextRead = incoming.read;
  if (desiredRead !== undefined) {
    if (incoming.read === desiredRead && archiveConfirmed) {
      readIntent.delete(incoming.id);
    } else {
      nextRead = desiredRead;
    }
  }
  if (nextArchived === true) {
    nextRead = true;
  }

  return {
    ...incoming,
    read: nextRead,
    ...(nextArchived !== undefined ? { archived: nextArchived } : {}),
  };
}
