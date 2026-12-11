import type { TFunction } from 'i18next';
import {
  SITUATION_BOARD_BUCKETS,
  SITUATION_BOARD_ITEM_KINDS,
  type SituationBoardBucket,
  type SituationBoardBucketCounts,
  type SituationBoardItem,
  type SituationBoardItemKind,
  type SituationBoardUpcomingKind,
  type SituationBoardWaitReason,
} from '../../api/situationBoardTypes';
import type { GatewayOnlineStatus } from '../../app/ownerDecisionInboxState';
import type { RealtimeSyncStatus } from '../../stores/realtimeSyncStore';

export type SituationBoardViewMode = 'status' | 'team' | 'kind';

export type SituationBoardFreshnessKind =
  | 'live'
  | 'reconnecting'
  | 'offline'
  | 'snapshot'
  | 'checking';

export interface BoardFreshnessView {
  readonly kind: SituationBoardFreshnessKind;
  readonly label: string;
  readonly timeText: string | null;
}

export interface SituationBoardBucketGroup {
  readonly bucket: SituationBoardBucket;
  readonly items: readonly SituationBoardItem[];
}

export interface SituationBoardLabeledGroup {
  readonly groupId: string;
  readonly label: string;
  readonly items: readonly SituationBoardItem[];
}

export interface SituationBoardKindGroup {
  readonly kind: SituationBoardItemKind;
  readonly items: readonly SituationBoardItem[];
}

const LIVE_FRESHNESS_WINDOW_MS = 45_000;
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export const BUCKET_TITLE_KEYS = {
  NEEDS_OWNER: 'situationBoard.bucket.NEEDS_OWNER',
  READY_FOR_REVIEW: 'situationBoard.bucket.READY_FOR_REVIEW',
  IN_PROGRESS: 'situationBoard.bucket.IN_PROGRESS',
  BLOCKED: 'situationBoard.bucket.BLOCKED',
  COMPLETED: 'situationBoard.bucket.COMPLETED',
} as const satisfies Readonly<Record<SituationBoardBucket, string>>;

export const ITEM_KIND_LABEL_KEYS = {
  DAG_RUN: 'situationBoard.kind.DAG_RUN',
  MISSION: 'situationBoard.kind.MISSION',
  GOVERNANCE_DECISION: 'situationBoard.kind.GOVERNANCE_DECISION',
  GOVERNANCE_PROCEDURE: 'situationBoard.kind.GOVERNANCE_PROCEDURE',
  DISCUSSION: 'situationBoard.kind.DISCUSSION',
  SCHEDULE: 'situationBoard.kind.SCHEDULE',
} as const satisfies Readonly<Record<SituationBoardItemKind, string>>;

export const WAIT_REASON_LABEL_KEYS = {
  NONE: 'situationBoard.waitReason.NONE',
  OWNER_DECISION: 'situationBoard.waitReason.OWNER_DECISION',
  OWNER_SETTLEMENT: 'situationBoard.waitReason.OWNER_SETTLEMENT',
  DISPATCH_UNKNOWN: 'situationBoard.waitReason.DISPATCH_UNKNOWN',
  PROVIDER_RATE_LIMIT: 'situationBoard.waitReason.PROVIDER_RATE_LIMIT',
  BUDGET_LIMIT: 'situationBoard.waitReason.BUDGET_LIMIT',
  AGENT_RESPONSE: 'situationBoard.waitReason.AGENT_RESPONSE',
  UPSTREAM_DEPENDENCY: 'situationBoard.waitReason.UPSTREAM_DEPENDENCY',
  PLAN_DRAFT: 'situationBoard.waitReason.PLAN_DRAFT',
  WAITING_EXECUTOR: 'situationBoard.waitReason.WAITING_EXECUTOR',
  NO_ACTIVE_WORKER: 'situationBoard.waitReason.NO_ACTIVE_WORKER',
  SCHEDULE_BLOCKED: 'situationBoard.waitReason.SCHEDULE_BLOCKED',
  DISCUSSION_PAUSED: 'situationBoard.waitReason.DISCUSSION_PAUSED',
  DISCUSSION_UNAVAILABLE: 'situationBoard.waitReason.DISCUSSION_UNAVAILABLE',
} as const satisfies Readonly<Record<SituationBoardWaitReason, string>>;

export const UPCOMING_KIND_LABEL_KEYS = {
  GOVERNANCE_OPINIONS_DEADLINE: 'situationBoard.upcoming.kind.GOVERNANCE_OPINIONS_DEADLINE',
  GOVERNANCE_BALLOTS_DEADLINE: 'situationBoard.upcoming.kind.GOVERNANCE_BALLOTS_DEADLINE',
  GOVERNANCE_STATEMENTS_DEADLINE: 'situationBoard.upcoming.kind.GOVERNANCE_STATEMENTS_DEADLINE',
  GOVERNANCE_VERIFICATION_DEADLINE: 'situationBoard.upcoming.kind.GOVERNANCE_VERIFICATION_DEADLINE',
  MISSION_SUBMISSION_CUTOFF: 'situationBoard.upcoming.kind.MISSION_SUBMISSION_CUTOFF',
  MISSION_CHECKPOINT: 'situationBoard.upcoming.kind.MISSION_CHECKPOINT',
  SCHEDULE_NEXT_RUN: 'situationBoard.upcoming.kind.SCHEDULE_NEXT_RUN',
} as const satisfies Readonly<Record<SituationBoardUpcomingKind, string>>;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatClockTime(epochMs: number): string {
  const date = new Date(epochMs);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatElapsedDuration(t: TFunction, deltaMs: number): string {
  const clamped = Math.max(0, deltaMs);
  if (clamped < MINUTE_MS) {
    return t('situationBoard.clock.lessThanMinute');
  }
  if (clamped < HOUR_MS) {
    const minutes = Math.floor(clamped / MINUTE_MS);
    return t('situationBoard.clock.minutes', { minutes });
  }
  if (clamped < DAY_MS) {
    const hours = Math.floor(clamped / HOUR_MS);
    const minutes = Math.floor((clamped % HOUR_MS) / MINUTE_MS);
    return minutes === 0
      ? t('situationBoard.clock.hours', { hours })
      : t('situationBoard.clock.hoursMinutes', { hours, minutes });
  }
  const days = Math.floor(clamped / DAY_MS);
  const hours = Math.floor((clamped % DAY_MS) / HOUR_MS);
  return hours === 0
    ? t('situationBoard.clock.days', { days })
    : t('situationBoard.clock.daysHours', { days, hours });
}

export function formatRelativeDue(t: TFunction, dueAtMs: number, nowMs: number): string {
  const diff = dueAtMs - nowMs;
  if (diff < 0) {
    return t('situationBoard.upcoming.overdue');
  }
  if (diff < MINUTE_MS) {
    return t('situationBoard.upcoming.dueNow');
  }
  return t('situationBoard.upcoming.dueIn', { duration: formatElapsedDuration(t, diff) });
}

export function resolveFreshnessView(params: {
  readonly t: TFunction;
  readonly gatewayHealth: GatewayOnlineStatus;
  readonly realtimeStatus: RealtimeSyncStatus;
  readonly lastFetchedAtMs: number | null;
  readonly generatedAtMs: number | null;
  readonly nowMs: number;
}): BoardFreshnessView {
  const { t, gatewayHealth, realtimeStatus, lastFetchedAtMs, generatedAtMs, nowMs } = params;
  const referenceMs = lastFetchedAtMs ?? generatedAtMs;
  const timeText = referenceMs !== null ? formatClockTime(referenceMs) : null;

  if (gatewayHealth === 'offline' || realtimeStatus === 'offline') {
    return {
      kind: 'offline',
      timeText,
      label:
        timeText !== null
          ? t('situationBoard.freshness.offline', { time: timeText })
          : t('situationBoard.freshness.offlineNoTime'),
    };
  }
  if (realtimeStatus === 'connecting' || realtimeStatus === 'resync_required') {
    return {
      kind: 'reconnecting',
      timeText,
      label:
        timeText !== null
          ? t('situationBoard.freshness.reconnecting', { time: timeText })
          : t('situationBoard.freshness.reconnectingNoTime'),
    };
  }
  if (
    realtimeStatus === 'live' &&
    lastFetchedAtMs !== null &&
    nowMs - lastFetchedAtMs <= LIVE_FRESHNESS_WINDOW_MS
  ) {
    const liveTime = formatClockTime(lastFetchedAtMs);
    return {
      kind: 'live',
      timeText: liveTime,
      label: t('situationBoard.freshness.live', { time: liveTime }),
    };
  }
  if (timeText !== null) {
    return {
      kind: 'snapshot',
      timeText,
      label: t('situationBoard.freshness.snapshot', { time: timeText }),
    };
  }
  return {
    kind: 'checking',
    timeText: null,
    label: t('situationBoard.freshness.checking'),
  };
}

export function bucketCountFromSummary(
  counts: SituationBoardBucketCounts,
  bucket: SituationBoardBucket,
): number {
  switch (bucket) {
    case 'NEEDS_OWNER':
      return counts.needsOwner;
    case 'READY_FOR_REVIEW':
      return counts.readyForReview;
    case 'IN_PROGRESS':
      return counts.inProgress;
    case 'BLOCKED':
      return counts.blocked;
    case 'COMPLETED':
      return counts.completed;
  }
}

export function groupItemsByBucket(
  items: readonly SituationBoardItem[],
): readonly SituationBoardBucketGroup[] {
  const byBucket = new Map<SituationBoardBucket, SituationBoardItem[]>();
  for (const bucket of SITUATION_BOARD_BUCKETS) {
    byBucket.set(bucket, []);
  }
  for (const item of items) {
    byBucket.get(item.bucket)?.push(item);
  }
  return SITUATION_BOARD_BUCKETS.map((bucket) => ({
    bucket,
    items: byBucket.get(bucket) ?? [],
  }));
}

export function groupItemsByTeam(
  items: readonly SituationBoardItem[],
  unassignedLabel: string,
): readonly SituationBoardLabeledGroup[] {
  const named = new Map<string, { readonly label: string; readonly items: SituationBoardItem[] }>();
  const unassigned: SituationBoardItem[] = [];
  for (const item of items) {
    if (item.teamId === null || item.teamName === null) {
      unassigned.push(item);
      continue;
    }
    const existing = named.get(item.teamId);
    if (existing !== undefined) {
      existing.items.push(item);
    } else {
      named.set(item.teamId, { label: item.teamName, items: [item] });
    }
  }
  const sortedNamed: SituationBoardLabeledGroup[] = [...named.entries()]
    .sort((left, right) => left[1].label.localeCompare(right[1].label) || left[0].localeCompare(right[0]))
    .map(([groupId, entry]) => ({
      groupId,
      label: entry.label,
      items: entry.items,
    }));
  if (unassigned.length > 0) {
    sortedNamed.push({
      groupId: '__project_wide__',
      label: unassignedLabel,
      items: unassigned,
    });
  }
  return sortedNamed;
}

export function groupItemsByKind(
  items: readonly SituationBoardItem[],
): readonly SituationBoardKindGroup[] {
  const byKind = new Map<SituationBoardItemKind, SituationBoardItem[]>();
  for (const kind of SITUATION_BOARD_ITEM_KINDS) {
    byKind.set(kind, []);
  }
  for (const item of items) {
    byKind.get(item.kind)?.push(item);
  }
  const groups: SituationBoardKindGroup[] = [];
  for (const kind of SITUATION_BOARD_ITEM_KINDS) {
    const list = byKind.get(kind) ?? [];
    if (list.length > 0) {
      groups.push({ kind, items: list });
    }
  }
  return groups;
}
