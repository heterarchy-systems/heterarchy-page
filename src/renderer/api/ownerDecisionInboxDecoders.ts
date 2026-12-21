import {
  WireDecodeError,
  decodeArray,
  expectEnum,
  expectInteger,
  expectNonEmptyString,
  expectNullable,
  expectRecord,
  expectString,
  hasOwnField,
} from '../../shared/decode';
import { decodeDagRunEscalation } from './dagRunEscalationDecoders';
import {
  decodeNativeOrganization,
  expectUuid,
  field,
  nullableField,
  type FieldDecoder,
} from './nativeOrganizationDecoders';
import { decodeDecision } from './orchestratorGovernanceDecoders';
import { decodeNamedActor, decodeRecallReview } from './organizationRecallDecoders';
import { decodeOwnerDecision } from './organizationSuccessionDecoders';
import {
  inboxItemDecisionId,
  type GatewayOpenDagRunEscalationItem,
  type GatewayOpenOwnerDecisionItem,
  type GatewayOpenScheduleCircuitItem,
  type OwnerDecisionInbox,
  type ProjectOpenDecisionCount,
} from './ownerDecisionInboxTypes';

const BLOCKING_OCCURRENCE_STATUSES: readonly ('parked' | 'dispatch_unknown')[] = [
  'parked',
  'dispatch_unknown',
];

const nonNegativeInt: FieldDecoder<number> = (value, path) => expectInteger(value, path, { min: 0 });

const expectCanonicalLowerUuid: FieldDecoder<string> = (value, path) => {
  const raw = expectString(value, path);
  const id = expectUuid(raw, path);
  if (raw !== id) {
    throw new WireDecodeError(path, 'must be a canonical lowercase UUID');
  }
  return id;
};

function check(condition: boolean, path: string, message: string): void {
  if (!condition) throw new WireDecodeError(path, message);
}

function sameId(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

function decodeProjectCount(value: unknown, path: string): ProjectOpenDecisionCount {
  const rec = expectRecord(value, path);
  return {
    projectId: field(rec, 'projectId', path, expectNonEmptyString),
    workspaceId: field(rec, 'workspaceId', path, expectCanonicalLowerUuid),
    openDecisionCount: field(rec, 'openDecisionCount', path, nonNegativeInt),
    scheduleAttentionCount: field(rec, 'scheduleAttentionCount', path, nonNegativeInt),
  };
}

function decodeTeamInboxItem(
  base: {
    readonly projectId: string | null;
    readonly projectName: string | null;
    readonly organization: ReturnType<typeof decodeNativeOrganization>;
  },
  rec: Record<string, unknown>,
  teamDecision: ReturnType<typeof decodeOwnerDecision>,
  path: string,
): GatewayOpenOwnerDecisionItem {
  const teamId = nullableField(rec, 'teamId', path, expectUuid);
  const teamName = nullableField(rec, 'teamName', path, expectNonEmptyString);
  const review = nullableField(rec, 'review', path, decodeRecallReview);
  const leader = nullableField(rec, 'leader', path, decodeNamedActor);
  if (teamId === null || teamName === null) {
    throw new WireDecodeError(path, 'team decision requires teamId and teamName');
  }
  check(teamDecision.state === 'OPEN', `${path}.teamDecision.state`, 'inbox decisions must be OPEN');
  const isRecallReview = teamDecision.kind === 'RECALL_REVIEW';
  check(isRecallReview === (review !== null) && (review !== null) === (leader !== null), path, 'review and leader must appear iff kind is RECALL_REVIEW');
  if (review !== null && leader !== null) {
    check(sameId(review.decisionId, teamDecision.decisionId), `${path}.review.decisionId`, 'does not match teamDecision.decisionId');
    check(sameId(leader.participationId, review.leaderParticipationId), `${path}.leader.participationId`, 'does not match review.leaderParticipationId');
    check(review.leadershipRevision === teamDecision.leadershipRevisionAtOpen, `${path}.review.leadershipRevision`, 'does not match teamDecision.leadershipRevisionAtOpen');
  }
  return { ...base, teamId, teamName, teamDecision, review, leader, orchestratorDecision: null };
}

function decodeInboxItem(value: unknown, path: string): GatewayOpenOwnerDecisionItem {
  const rec = expectRecord(value, path);
  const projectId = nullableField(rec, 'projectId', path, expectNonEmptyString);
  const projectName = nullableField(rec, 'projectName', path, expectNonEmptyString);
  check((projectId === null) === (projectName === null), path, 'projectId and projectName must both be present or null');

  const organization = field(rec, 'organization', path, decodeNativeOrganization);
  check(organization.state === 'ACTIVE', `${path}.organization.state`, 'inbox organizations must be ACTIVE');
  check(organization.workspaceId !== null, `${path}.organization.workspaceId`, 'inbox organization must link a workspace');
  if (organization.workspaceId !== null) {
    check(!sameId(organization.workspaceId, organization.organizationId), `${path}.organization.workspaceId`, 'must differ from organizationId');
  }

  const teamDecision = nullableField(rec, 'teamDecision', path, decodeOwnerDecision);
  const orchestratorDecision = nullableField(rec, 'orchestratorDecision', path, decodeDecision);
  check((teamDecision !== null) !== (orchestratorDecision !== null), path, 'must carry exactly one of teamDecision or orchestratorDecision');

  const base = { projectId, projectName, organization };
  if (teamDecision !== null) {
    return decodeTeamInboxItem(base, rec, teamDecision, path);
  }
  const teamId = nullableField(rec, 'teamId', path, expectUuid);
  const teamName = nullableField(rec, 'teamName', path, expectNonEmptyString);
  const review = nullableField(rec, 'review', path, decodeRecallReview);
  const leader = nullableField(rec, 'leader', path, decodeNamedActor);
  check(teamId === null && teamName === null && review === null && leader === null, path, 'orchestrator decision must clear team fields');
  if (orchestratorDecision === null) {
    throw new WireDecodeError(path, 'missing orchestratorDecision');
  }
  check(orchestratorDecision.state === 'OPEN', `${path}.orchestratorDecision.state`, 'inbox decisions must be OPEN');
  return { ...base, teamId: null, teamName: null, teamDecision: null, review: null, leader: null, orchestratorDecision };
}

function checkInboxCounts(inbox: OwnerDecisionInbox, path: string): void {
  check(inbox.totalCount === inbox.decisions.length, `${path}.totalCount`, 'must equal decisions.length');

  const projectMap = new Map<string, ProjectOpenDecisionCount>();
  const workspaceCountByWs = new Map<string, number>();
  for (const entry of inbox.byProject) {
    check(!projectMap.has(entry.projectId), `${path}.byProject`, 'must not repeat projectId');
    projectMap.set(entry.projectId, entry);
    const existingWsCount = workspaceCountByWs.get(entry.workspaceId);
    if (existingWsCount !== undefined) {
      check(existingWsCount === entry.openDecisionCount, `${path}.byProject`, 'projects sharing a workspaceId must report equal openDecisionCount');
    } else {
      workspaceCountByWs.set(entry.workspaceId, entry.openDecisionCount);
    }
  }

  const seenDecisionIds = new Set<string>();
  const decisionCountsByWs = new Map<string, number>();
  let orphanCount = 0;
  for (const item of inbox.decisions) {
    const decisionId = inboxItemDecisionId(item).toLowerCase();
    check(!seenDecisionIds.has(decisionId), `${path}.decisions`, 'must not repeat decisionId');
    seenDecisionIds.add(decisionId);

    const orgWs = (item.organization.workspaceId ?? '').toLowerCase();
    decisionCountsByWs.set(orgWs, (decisionCountsByWs.get(orgWs) ?? 0) + 1);
    if (item.projectId === null) {
      check(!workspaceCountByWs.has(orgWs), `${path}.decisions`, 'orphan item workspaceId must not appear in byProject');
      orphanCount += 1;
    } else {
      const entry = projectMap.get(item.projectId);
      check(entry !== undefined && entry.workspaceId === orgWs, `${path}.decisions`, 'item projectId must exist in byProject with matching workspaceId');
    }
  }

  let workspaceSum = 0;
  for (const [workspaceId, expectedCount] of workspaceCountByWs.entries()) {
    check(expectedCount === (decisionCountsByWs.get(workspaceId) ?? 0), `${path}.byProject`, 'openDecisionCount must match decisions for its workspaceId');
    workspaceSum += expectedCount;
  }
  check(workspaceSum + orphanCount === inbox.totalCount, `${path}.totalCount`, 'partition sum plus orphan count must equal totalCount');

  const seenEscalationIds = new Set<string>();
  for (const esc of inbox.dagRunEscalations) {
    const idKey = esc.escalationId.toLowerCase();
    check(!seenEscalationIds.has(idKey), `${path}.dagRunEscalations`, 'must not repeat escalationId');
    seenEscalationIds.add(idKey);
  }

  const seenScheduleIds = new Set<string>();
  for (const circuit of inbox.scheduleCircuits) {
    check(!seenScheduleIds.has(circuit.scheduleId), `${path}.scheduleCircuits`, 'must not repeat scheduleId');
    seenScheduleIds.add(circuit.scheduleId);
  }
}

function decodeDagRunEscalationItem(
  value: unknown,
  path: string,
): GatewayOpenDagRunEscalationItem {
  const rec = expectRecord(value, path);
  const projectId = nullableField(rec, 'projectId', path, expectNonEmptyString);
  const projectName = nullableField(rec, 'projectName', path, expectNonEmptyString);
  check((projectId === null) === (projectName === null), path, 'projectId and projectName must both be present or null');
  const workspaceId = field(rec, 'workspaceId', path, expectCanonicalLowerUuid);
  const dagRunId = field(rec, 'dagRunId', path, expectCanonicalLowerUuid);
  const escalation = decodeDagRunEscalation(rec, path);
  check(escalation.lifecycleStatus === 'OPEN', `${path}.lifecycleStatus`, 'inbox escalations must be OPEN');
  return {
    projectId,
    projectName,
    workspaceId,
    dagRunId,
    ...escalation,
  };
}

function decodeScheduleCircuitItem(
  value: unknown,
  path: string,
): GatewayOpenScheduleCircuitItem {
  const rec = expectRecord(value, path);
  const projectId = nullableField(rec, 'projectId', path, expectNonEmptyString);
  const projectName = nullableField(rec, 'projectName', path, expectNonEmptyString);
  check((projectId === null) === (projectName === null), path, 'projectId and projectName must both be present or null');
  const blockingOccurrenceId = nullableField(rec, 'blockingOccurrenceId', path, expectNonEmptyString);
  const blockingOccurrenceStatus = nullableField(rec, 'blockingOccurrenceStatus', path, (v, p) =>
    expectEnum(v, p, BLOCKING_OCCURRENCE_STATUSES),
  );
  check(
    (blockingOccurrenceId === null) === (blockingOccurrenceStatus === null),
    path,
    'blockingOccurrenceId and blockingOccurrenceStatus must both be present or null',
  );
  const hasDegraded =
    hasOwnField(rec, 'consecutiveDegradedCount') && rec.consecutiveDegradedCount !== undefined;
  const consecutiveDegradedCount = hasDegraded
    ? nonNegativeInt(rec.consecutiveDegradedCount, `${path}.consecutiveDegradedCount`)
    : undefined;
  const hasDeadman =
    hasOwnField(rec, 'deadmanAlertedAtMs') && rec.deadmanAlertedAtMs !== undefined;
  const deadmanAlertedAtMs = hasDeadman
    ? expectNullable(rec.deadmanAlertedAtMs, `${path}.deadmanAlertedAtMs`, nonNegativeInt)
    : undefined;
  return {
    projectId,
    projectName,
    scheduleId: field(rec, 'scheduleId', path, expectNonEmptyString),
    title: field(rec, 'title', path, expectNonEmptyString),
    workspaceId: nullableField(rec, 'workspaceId', path, expectCanonicalLowerUuid),
    circuitOpenAtMs: field(rec, 'circuitOpenAtMs', path, nonNegativeInt),
    consecutiveFailures: field(rec, 'consecutiveFailures', path, nonNegativeInt),
    ...(consecutiveDegradedCount !== undefined ? { consecutiveDegradedCount } : {}),
    maxConsecutiveFailures: field(rec, 'maxConsecutiveFailures', path, nonNegativeInt),
    ...(deadmanAlertedAtMs !== undefined ? { deadmanAlertedAtMs } : {}),
    lastRunStatus: nullableField(rec, 'lastRunStatus', path, expectString),
    blockingOccurrenceId,
    blockingOccurrenceStatus,
    blockingExecutionId: nullableField(rec, 'blockingExecutionId', path, expectNonEmptyString),
  };
}

export function decodeOwnerDecisionInbox(value: unknown): OwnerDecisionInbox {
  const path = 'orchestration.ownerDecisionInbox';
  const rec = expectRecord(value, path);
  const inbox: OwnerDecisionInbox = {
    totalCount: field(rec, 'totalCount', path, nonNegativeInt),
    byProject: field(rec, 'byProject', path, (v, p) => decodeArray(v, p, decodeProjectCount)),
    decisions: field(rec, 'decisions', path, (v, p) => decodeArray(v, p, decodeInboxItem)),
    dagRunEscalations: field(rec, 'dagRunEscalations', path, (v, p) =>
      decodeArray(v, p, decodeDagRunEscalationItem),
    ),
    scheduleCircuits: field(rec, 'scheduleCircuits', path, (v, p) =>
      decodeArray(v, p, decodeScheduleCircuitItem),
    ),
  };
  checkInboxCounts(inbox, path);
  return inbox;
}
