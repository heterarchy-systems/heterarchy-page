import {
  WireDecodeError,
  decodeArray,
  expectEnum,
  expectInteger,
  expectNonEmptyString,
  expectRecord,
  expectString,
  hasOwnField,
} from '../../shared/decode';
import {
  expectUuid,
  field,
  nullableField,
  type FieldDecoder,
} from './nativeOrganizationDecoders';
import {
  SITUATION_BOARD_BUCKETS,
  SITUATION_BOARD_DRILL_DOWN_TARGETS,
  SITUATION_BOARD_ITEM_KINDS,
  SITUATION_BOARD_UPCOMING_KINDS,
  SITUATION_BOARD_WAIT_REASONS,
  type ProjectSituationBoardResponse,
  type SituationBoardBucket,
  type SituationBoardBucketCounts,
  type SituationBoardDrillDown,
  type SituationBoardItem,
  type SituationBoardUpcomingItem,
} from './situationBoardTypes';

const ROOT_KEYS: ReadonlySet<string> = new Set([
  'projectId',
  'projectName',
  'workspaceId',
  'organizationId',
  'organizationName',
  'generatedAtMs',
  'counts',
  'items',
  'upcoming',
]);

const COUNTS_KEYS: ReadonlySet<string> = new Set([
  'needsOwner',
  'readyForReview',
  'inProgress',
  'blocked',
  'completed',
]);

const DRILL_DOWN_KEYS: ReadonlySet<string> = new Set([
  'target',
  'dagRunId',
  'organizationId',
  'teamId',
  'decisionId',
  'missionId',
  'discussionSessionId',
  'scheduleId',
]);

const ITEM_KEYS: ReadonlySet<string> = new Set([
  'itemId',
  'kind',
  'bucket',
  'waitReason',
  'title',
  'stateLabel',
  'statusDetail',
  'teamId',
  'teamName',
  'organizationId',
  'subjectId',
  'artifactHint',
  'startedAtMs',
  'waitingOwnerSinceMs',
  'lastActivityAtMs',
  'nextDeadlineAtMs',
  'drillDown',
]);

const UPCOMING_KEYS: ReadonlySet<string> = new Set([
  'eventId',
  'kind',
  'title',
  'dueAtMs',
  'teamId',
  'teamName',
  'itemId',
]);

const BUCKET_RANK: Readonly<Record<SituationBoardBucket, number>> = {
  NEEDS_OWNER: 0,
  READY_FOR_REVIEW: 1,
  IN_PROGRESS: 2,
  BLOCKED: 3,
  COMPLETED: 4,
};

const nonNegativeInt: FieldDecoder<number> = (value, path) =>
  expectInteger(value, path, { min: 0 });

function check(condition: boolean, path: string, message: string): void {
  if (!condition) {
    throw new WireDecodeError(path, message);
  }
}

function compareCodePoint(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function expectClosedRecord(
  value: unknown,
  allowedKeys: ReadonlySet<string>,
  path: string,
): Record<string, unknown> {
  const rec = expectRecord(value, path);
  for (const key of Object.keys(rec)) {
    if (!allowedKeys.has(key)) {
      throw new WireDecodeError(`${path}.${key}`, 'unexpected unknown field');
    }
  }
  for (const requiredKey of allowedKeys) {
    if (!hasOwnField(rec, requiredKey)) {
      throw new WireDecodeError(`${path}.${requiredKey}`, 'missing required field');
    }
  }
  return rec;
}

function decodeCounts(value: unknown, path: string): SituationBoardBucketCounts {
  const rec = expectClosedRecord(value, COUNTS_KEYS, path);
  return {
    needsOwner: field(rec, 'needsOwner', path, nonNegativeInt),
    readyForReview: field(rec, 'readyForReview', path, nonNegativeInt),
    inProgress: field(rec, 'inProgress', path, nonNegativeInt),
    blocked: field(rec, 'blocked', path, nonNegativeInt),
    completed: field(rec, 'completed', path, nonNegativeInt),
  };
}

function validateDrillDownTargetFields(drillDown: SituationBoardDrillDown, path: string): void {
  switch (drillDown.target) {
    case 'DAG_RUN':
      check(drillDown.dagRunId !== null, `${path}.dagRunId`, 'required when target is DAG_RUN');
      return;
    case 'GOVERNANCE':
      check(drillDown.organizationId !== null, `${path}.organizationId`, 'required when target is GOVERNANCE');
      return;
    case 'DECISION_INBOX':
      check(
        drillDown.organizationId !== null,
        `${path}.organizationId`,
        'required when target is DECISION_INBOX',
      );
      return;
    case 'MISSION':
      check(drillDown.organizationId !== null, `${path}.organizationId`, 'required when target is MISSION');
      check(drillDown.teamId !== null, `${path}.teamId`, 'required when target is MISSION');
      check(drillDown.missionId !== null, `${path}.missionId`, 'required when target is MISSION');
      return;
    case 'DISCUSSION':
      check(
        drillDown.discussionSessionId !== null,
        `${path}.discussionSessionId`,
        'required when target is DISCUSSION',
      );
      return;
    case 'SCHEDULE':
      check(drillDown.scheduleId !== null, `${path}.scheduleId`, 'required when target is SCHEDULE');
      return;
  }
}

function decodeDrillDown(value: unknown, path: string): SituationBoardDrillDown {
  const rec = expectClosedRecord(value, DRILL_DOWN_KEYS, path);
  const drillDown: SituationBoardDrillDown = {
    target: field(rec, 'target', path, (v, p) => expectEnum(v, p, SITUATION_BOARD_DRILL_DOWN_TARGETS)),
    dagRunId: nullableField(rec, 'dagRunId', path, expectUuid),
    organizationId: nullableField(rec, 'organizationId', path, expectUuid),
    teamId: nullableField(rec, 'teamId', path, expectUuid),
    decisionId: nullableField(rec, 'decisionId', path, expectUuid),
    missionId: nullableField(rec, 'missionId', path, expectUuid),
    discussionSessionId: nullableField(rec, 'discussionSessionId', path, expectNonEmptyString),
    scheduleId: nullableField(rec, 'scheduleId', path, expectNonEmptyString),
  };
  validateDrillDownTargetFields(drillDown, path);
  return drillDown;
}

function validateItemInvariants(item: SituationBoardItem, path: string): void {
  check(
    (item.teamId === null) === (item.teamName === null),
    path,
    'teamId and teamName must both be non-null or both be null',
  );
  check(
    item.lastActivityAtMs >= item.startedAtMs,
    `${path}.lastActivityAtMs`,
    'must be >= startedAtMs',
  );
  const expectsWaitingOwner =
    item.bucket === 'NEEDS_OWNER' ||
    (item.bucket === 'READY_FOR_REVIEW' && item.waitReason === 'OWNER_SETTLEMENT');
  check(
    (item.waitingOwnerSinceMs !== null) === expectsWaitingOwner,
    `${path}.waitingOwnerSinceMs`,
    'must be non-null iff bucket is NEEDS_OWNER or (READY_FOR_REVIEW with OWNER_SETTLEMENT)',
  );
  if (item.kind === 'GOVERNANCE_DECISION' && item.drillDown.target === 'DECISION_INBOX') {
    check(
      item.drillDown.organizationId !== null && item.drillDown.decisionId !== null,
      `${path}.drillDown`,
      'governance decision targeting DECISION_INBOX requires organizationId and decisionId',
    );
  }
}

function decodeItem(value: unknown, path: string): SituationBoardItem {
  const rec = expectClosedRecord(value, ITEM_KEYS, path);
  const item: SituationBoardItem = {
    itemId: field(rec, 'itemId', path, expectNonEmptyString),
    kind: field(rec, 'kind', path, (v, p) => expectEnum(v, p, SITUATION_BOARD_ITEM_KINDS)),
    bucket: field(rec, 'bucket', path, (v, p) => expectEnum(v, p, SITUATION_BOARD_BUCKETS)),
    waitReason: field(rec, 'waitReason', path, (v, p) => expectEnum(v, p, SITUATION_BOARD_WAIT_REASONS)),
    title: field(rec, 'title', path, expectNonEmptyString),
    stateLabel: field(rec, 'stateLabel', path, expectNonEmptyString),
    statusDetail: nullableField(rec, 'statusDetail', path, expectString),
    teamId: nullableField(rec, 'teamId', path, expectUuid),
    teamName: nullableField(rec, 'teamName', path, expectNonEmptyString),
    organizationId: nullableField(rec, 'organizationId', path, expectUuid),
    subjectId: field(rec, 'subjectId', path, expectNonEmptyString),
    artifactHint: nullableField(rec, 'artifactHint', path, expectString),
    startedAtMs: field(rec, 'startedAtMs', path, nonNegativeInt),
    waitingOwnerSinceMs: nullableField(rec, 'waitingOwnerSinceMs', path, nonNegativeInt),
    lastActivityAtMs: field(rec, 'lastActivityAtMs', path, nonNegativeInt),
    nextDeadlineAtMs: nullableField(rec, 'nextDeadlineAtMs', path, nonNegativeInt),
    drillDown: field(rec, 'drillDown', path, decodeDrillDown),
  };
  validateItemInvariants(item, path);
  return item;
}

function decodeUpcomingItem(value: unknown, path: string): SituationBoardUpcomingItem {
  const rec = expectClosedRecord(value, UPCOMING_KEYS, path);
  const teamId = nullableField(rec, 'teamId', path, expectUuid);
  const teamName = nullableField(rec, 'teamName', path, expectNonEmptyString);
  check(
    (teamId === null) === (teamName === null),
    path,
    'teamId and teamName must both be non-null or both be null',
  );
  return {
    eventId: field(rec, 'eventId', path, expectNonEmptyString),
    kind: field(rec, 'kind', path, (v, p) => expectEnum(v, p, SITUATION_BOARD_UPCOMING_KINDS)),
    title: field(rec, 'title', path, expectNonEmptyString),
    dueAtMs: field(rec, 'dueAtMs', path, nonNegativeInt),
    teamId,
    teamName,
    itemId: nullableField(rec, 'itemId', path, expectNonEmptyString),
  };
}

const SCHEDULE_EVENT_PREFIX = 'schedule:';
const SCHEDULE_EVENT_SUFFIX = ':NEXT';

/** Extracts a schedule ID from its event key while preserving colons inside the ID. */
export function scheduleIdFromUpcomingEventId(eventId: string): string | null {
  if (!eventId.startsWith(SCHEDULE_EVENT_PREFIX) || !eventId.endsWith(SCHEDULE_EVENT_SUFFIX)) {
    return null;
  }
  const scheduleId = eventId.slice(SCHEDULE_EVENT_PREFIX.length, -SCHEDULE_EVENT_SUFFIX.length);
  return scheduleId.length > 0 ? scheduleId : null;
}

function compareItemsInSameBucket(left: SituationBoardItem, right: SituationBoardItem): number {
  if (left.bucket === 'NEEDS_OWNER') {
    const leftWait = left.waitingOwnerSinceMs ?? left.startedAtMs;
    const rightWait = right.waitingOwnerSinceMs ?? right.startedAtMs;
    if (leftWait !== rightWait) return leftWait - rightWait;
    if (left.startedAtMs !== right.startedAtMs) return left.startedAtMs - right.startedAtMs;
    return compareCodePoint(left.itemId, right.itemId);
  }
  if (left.bucket === 'COMPLETED') {
    if (left.lastActivityAtMs !== right.lastActivityAtMs) {
      return right.lastActivityAtMs - left.lastActivityAtMs;
    }
    return compareCodePoint(left.itemId, right.itemId);
  }
  if (left.startedAtMs !== right.startedAtMs) return left.startedAtMs - right.startedAtMs;
  return compareCodePoint(left.itemId, right.itemId);
}

function compareItemsCanonical(left: SituationBoardItem, right: SituationBoardItem): number {
  const rankDiff = BUCKET_RANK[left.bucket] - BUCKET_RANK[right.bucket];
  if (rankDiff !== 0) return rankDiff;
  return compareItemsInSameBucket(left, right);
}

function validateItemCollection(
  items: readonly SituationBoardItem[],
  counts: SituationBoardBucketCounts,
  path: string,
): ReadonlySet<string> {
  const seenIds = new Set<string>();
  const actual = {
    needsOwner: 0,
    readyForReview: 0,
    inProgress: 0,
    blocked: 0,
    completed: 0,
  };
  let previous: SituationBoardItem | null = null;
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (item === undefined) continue;
    const itemPath = `${path}.items[${String(index)}]`;
    check(!seenIds.has(item.itemId), `${itemPath}.itemId`, `duplicate itemId "${item.itemId}"`);
    seenIds.add(item.itemId);
    if (previous !== null) {
      check(
        compareItemsCanonical(previous, item) < 0,
        itemPath,
        'items are not in canonical bucket and tie-breaker order',
      );
    }
    previous = item;
    if (item.bucket === 'NEEDS_OWNER') actual.needsOwner += 1;
    else if (item.bucket === 'READY_FOR_REVIEW') actual.readyForReview += 1;
    else if (item.bucket === 'IN_PROGRESS') actual.inProgress += 1;
    else if (item.bucket === 'BLOCKED') actual.blocked += 1;
    else actual.completed += 1;
  }
  check(
    counts.needsOwner === actual.needsOwner &&
      counts.readyForReview === actual.readyForReview &&
      counts.inProgress === actual.inProgress &&
      counts.blocked === actual.blocked &&
      counts.completed === actual.completed,
    `${path}.counts`,
    'counts must exactly match items[].bucket histogram',
  );
  return seenIds;
}

function validateUpcomingCollection(
  upcoming: readonly SituationBoardUpcomingItem[],
  itemIds: ReadonlySet<string>,
  path: string,
): void {
  const seenEventIds = new Set<string>();
  let previous: SituationBoardUpcomingItem | null = null;
  for (let index = 0; index < upcoming.length; index += 1) {
    const entry = upcoming[index];
    if (entry === undefined) continue;
    const entryPath = `${path}.upcoming[${String(index)}]`;
    check(
      !seenEventIds.has(entry.eventId),
      `${entryPath}.eventId`,
      `duplicate eventId "${entry.eventId}"`,
    );
    seenEventIds.add(entry.eventId);
    if (entry.itemId !== null) {
      check(
        itemIds.has(entry.itemId),
        `${entryPath}.itemId`,
        `references unknown itemId "${entry.itemId}"`,
      );
    }
    if (entry.kind === 'SCHEDULE_NEXT_RUN' && entry.itemId === null) {
      check(
        scheduleIdFromUpcomingEventId(entry.eventId) !== null,
        `${entryPath}.eventId`,
        'must use schedule:<scheduleId>:NEXT when itemId is null',
      );
    }
    if (previous !== null) {
      const ordered =
        previous.dueAtMs < entry.dueAtMs ||
        (previous.dueAtMs === entry.dueAtMs && compareCodePoint(previous.eventId, entry.eventId) < 0);
      check(ordered, entryPath, 'upcoming events are not ordered by (dueAtMs ASC, eventId ASC)');
    }
    previous = entry;
  }
}

export function decodeProjectSituationBoardResponse(
  value: unknown,
  expectedProjectId?: string,
): ProjectSituationBoardResponse {
  const path = 'orchestration.projectSituationBoard';
  const rec = expectClosedRecord(value, ROOT_KEYS, path);
  const projectId = field(rec, 'projectId', path, expectNonEmptyString);
  if (expectedProjectId !== undefined) {
    check(
      projectId.toLowerCase() === expectedProjectId.toLowerCase(),
      `${path}.projectId`,
      'does not match the requested project',
    );
  }
  const organizationId = nullableField(rec, 'organizationId', path, expectUuid);
  const organizationName = nullableField(rec, 'organizationName', path, expectNonEmptyString);
  check(
    (organizationId === null) === (organizationName === null),
    path,
    'organizationId and organizationName must both be non-null or both be null',
  );
  const counts = field(rec, 'counts', path, decodeCounts);
  const items = field(rec, 'items', path, (v, p) => decodeArray(v, p, decodeItem));
  const upcoming = field(rec, 'upcoming', path, (v, p) => decodeArray(v, p, decodeUpcomingItem));
  const itemIds = validateItemCollection(items, counts, path);
  validateUpcomingCollection(upcoming, itemIds, path);
  return {
    projectId,
    projectName: field(rec, 'projectName', path, expectNonEmptyString),
    workspaceId: field(rec, 'workspaceId', path, expectUuid),
    organizationId,
    organizationName,
    generatedAtMs: field(rec, 'generatedAtMs', path, nonNegativeInt),
    counts,
    items,
    upcoming,
  };
}
