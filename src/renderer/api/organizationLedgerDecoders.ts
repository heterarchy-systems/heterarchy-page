import {
  WireDecodeError,
  decodeArray,
  expectBoolean,
  expectEnum,
  expectInteger,
  expectNonEmptyString,
  expectNullable,
  expectRecord,
  expectString,
  requireField,
} from '../../shared/decode';
import {
  parseLocationId,
  parseLocationRevision,
  parseRequestId,
  parseWorkspaceId,
  parseWorkspaceRevision,
  type WorkspaceId,
} from '../../shared/ids';
import type {
  OperatorLeadershipMutationResponse,
  OrganizationElectionWire,
  OrganizationLeadershipReceipt,
  OrganizationLeadershipState,
  OrganizationLeadershipViewResponse,
  OrganizationLeadershipWire,
  OrganizationReviewHistoryEntry,
  OrganizationReviewHistoryPage,
  OrganizationScopedTeamMemberWire,
  OrganizationScopedTeamWire,
  OrganizationTeamCreatorRecord,
  OrganizationTeamMemberRecord,
  OrganizationTeamMembersPageResponse,
  OrganizationTeamMutationWire,
  OrganizationTeamPageResponse,
  OrganizationTeamRecord,
  OrganizationWorkspaceScope,
  RetireOrganizationTeamResponse,
  WorkCreditScoreSnapshot,
  WorkCreditSubjectScore,
} from './organizationLedgerTypes';

const ORGANIZATION_LEADERSHIP_STATES: readonly OrganizationLeadershipState[] = [
  'leaderless',
  'bootstrapping',
  'stabilizing',
  'active',
  'electing',
  'authority_pending',
  'failover_required',
  'vacant',
  'recovery_required',
];

function readNullable<T>(
  rec: Record<string, unknown>,
  key: string,
  path: string,
  decode: (value: unknown, fieldPath: string) => T,
): T | null {
  return expectNullable(requireField(rec, key, path), `${path}.${key}`, decode);
}

function assertWorkspaceCorrelation(
  actual: WorkspaceId,
  expected: WorkspaceId | undefined,
  path: string,
): void {
  if (expected !== undefined && actual !== expected) {
    throw new WireDecodeError(path, `expected workspaceId ${expected}, got ${actual}`);
  }
}

function decodeWorkspaceScope(value: unknown, path: string): OrganizationWorkspaceScope {
  const rec = expectRecord(value, path);
  return {
    workspaceId: parseWorkspaceId(requireField(rec, 'workspaceId', path), `${path}.workspaceId`),
    locationId: parseLocationId(requireField(rec, 'locationId', path), `${path}.locationId`),
    locationRevision: parseLocationRevision(
      requireField(rec, 'locationRevision', path),
      `${path}.locationRevision`,
    ),
    workspaceRevision: parseWorkspaceRevision(
      requireField(rec, 'workspaceRevision', path),
      `${path}.workspaceRevision`,
    ),
    locator: expectNonEmptyString(requireField(rec, 'locator', path), `${path}.locator`),
  };
}

function decodeTeamRecord(
  value: unknown,
  path: string,
  expectedWorkspaceId?: WorkspaceId,
): OrganizationTeamRecord {
  const rec = expectRecord(value, path);
  const workspaceId = parseWorkspaceId(
    requireField(rec, 'workspaceId', path),
    `${path}.workspaceId`,
  );
  assertWorkspaceCorrelation(workspaceId, expectedWorkspaceId, `${path}.workspaceId`);
  return {
    teamId: expectNonEmptyString(requireField(rec, 'teamId', path), `${path}.teamId`),
    workspaceId,
    name: expectString(requireField(rec, 'name', path), `${path}.name`),
    purpose: expectString(requireField(rec, 'purpose', path), `${path}.purpose`),
    state: expectNonEmptyString(requireField(rec, 'state', path), `${path}.state`),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 0 }),
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`, {
      min: 0,
    }),
    updatedAtMs: expectInteger(requireField(rec, 'updatedAtMs', path), `${path}.updatedAtMs`, {
      min: 0,
    }),
    formedAtMs: readNullable(rec, 'formedAtMs', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 0 }),
    ),
  };
}

export function decodeOrganizationTeamPageResponse(
  value: unknown,
  expectedWorkspaceId?: WorkspaceId,
): OrganizationTeamPageResponse {
  const path = 'orchestration.teams';
  const rec = expectRecord(value, path);
  return {
    items: decodeArray(requireField(rec, 'items', path), `${path}.items`, (item, itemPath) =>
      decodeTeamRecord(item, itemPath, expectedWorkspaceId),
    ),
    truncated: expectBoolean(requireField(rec, 'truncated', path), `${path}.truncated`),
  };
}

function decodeTeamMemberRecord(value: unknown, path: string): OrganizationTeamMemberRecord {
  const rec = expectRecord(value, path);
  return {
    participationId: expectNonEmptyString(
      requireField(rec, 'participationId', path),
      `${path}.participationId`,
    ),
    profileId: readNullable(rec, 'profileId', path, expectNonEmptyString),
    role: readNullable(rec, 'role', path, expectString),
    state: expectNonEmptyString(requireField(rec, 'state', path), `${path}.state`),
    revision: expectInteger(requireField(rec, 'revision', path), `${path}.revision`, { min: 0 }),
    joinedAtMs: expectInteger(requireField(rec, 'joinedAtMs', path), `${path}.joinedAtMs`, {
      min: 0,
    }),
    leftAtMs: readNullable(rec, 'leftAtMs', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 0 }),
    ),
  };
}

export function decodeOrganizationTeamMembersPageResponse(
  value: unknown,
): OrganizationTeamMembersPageResponse {
  const path = 'orchestration.teamMembers';
  const rec = expectRecord(value, path);
  return {
    items: decodeArray(requireField(rec, 'items', path), `${path}.items`, decodeTeamMemberRecord),
    truncated: expectBoolean(requireField(rec, 'truncated', path), `${path}.truncated`),
  };
}

function decodeTeamCreatorRecord(value: unknown, path: string): OrganizationTeamCreatorRecord {
  const rec = expectRecord(value, path);
  return {
    key: expectNonEmptyString(requireField(rec, 'key', path), `${path}.key`),
    displayName: expectString(requireField(rec, 'displayName', path), `${path}.displayName`),
    participationId: readNullable(rec, 'participationId', path, expectNonEmptyString),
    profileId: readNullable(rec, 'profileId', path, expectNonEmptyString),
    participantId: readNullable(rec, 'participantId', path, expectNonEmptyString),
    sessionId: readNullable(rec, 'sessionId', path, expectNonEmptyString),
  };
}

function decodeScopedTeamWire(
  value: unknown,
  path: string,
  expectedWorkspaceId?: WorkspaceId,
): OrganizationScopedTeamWire {
  const rec = expectRecord(value, path);
  return {
    ...decodeTeamRecord(rec, path, expectedWorkspaceId),
    createdBy: decodeTeamCreatorRecord(
      requireField(rec, 'createdBy', path),
      `${path}.createdBy`,
    ),
  };
}

function decodeScopedTeamMemberWire(
  value: unknown,
  path: string,
): OrganizationScopedTeamMemberWire {
  const rec = expectRecord(value, path);
  return {
    ...decodeTeamMemberRecord(rec, path),
    workspaceId: parseWorkspaceId(requireField(rec, 'workspaceId', path), `${path}.workspaceId`),
    teamId: expectNonEmptyString(requireField(rec, 'teamId', path), `${path}.teamId`),
    displayName: readNullable(rec, 'displayName', path, expectString),
  };
}

function decodeTeamMutationWire(
  value: unknown,
  path: string,
  expectedWorkspaceId?: WorkspaceId,
): OrganizationTeamMutationWire {
  const rec = expectRecord(value, path);
  return {
    team: decodeScopedTeamWire(requireField(rec, 'team', path), `${path}.team`, expectedWorkspaceId),
    membership: readNullable(rec, 'membership', path, decodeScopedTeamMemberWire),
    initialMembers: decodeArray(
      requireField(rec, 'initialMembers', path),
      `${path}.initialMembers`,
      decodeScopedTeamMemberWire,
    ),
    created: expectBoolean(requireField(rec, 'created', path), `${path}.created`),
    replayed: expectBoolean(requireField(rec, 'replayed', path), `${path}.replayed`),
  };
}

export function decodeRetireOrganizationTeamResponse(
  value: unknown,
  expectedWorkspaceId?: WorkspaceId,
  expectedTeamId?: string,
): RetireOrganizationTeamResponse {
  const path = 'orchestration.teamRetire';
  const rec = expectRecord(value, path);
  const scope = decodeWorkspaceScope(requireField(rec, 'scope', path), `${path}.scope`);
  assertWorkspaceCorrelation(scope.workspaceId, expectedWorkspaceId, `${path}.scope.workspaceId`);
  const teamId = expectNonEmptyString(requireField(rec, 'teamId', path), `${path}.teamId`);
  if (expectedTeamId !== undefined && teamId !== expectedTeamId) {
    throw new WireDecodeError(`${path}.teamId`, `expected teamId ${expectedTeamId}, got ${teamId}`);
  }
  return {
    scope,
    requestId: parseRequestId(requireField(rec, 'requestId', path), `${path}.requestId`),
    teamId,
    mutation: decodeTeamMutationWire(
      requireField(rec, 'mutation', path),
      `${path}.mutation`,
      expectedWorkspaceId,
    ),
  };
}

function decodeElectionWire(value: unknown, path: string): OrganizationElectionWire {
  const rec = expectRecord(value, path);
  return {
    electionId: expectNonEmptyString(requireField(rec, 'electionId', path), `${path}.electionId`),
    state: expectNonEmptyString(requireField(rec, 'state', path), `${path}.state`),
    ballotDeadlineMs: expectInteger(
      requireField(rec, 'ballotDeadlineMs', path),
      `${path}.ballotDeadlineMs`,
      { min: 0 },
    ),
    deadlinePassed: expectBoolean(
      requireField(rec, 'deadlinePassed', path),
      `${path}.deadlinePassed`,
    ),
    electorateSize: expectInteger(
      requireField(rec, 'electorateSize', path),
      `${path}.electorateSize`,
      { min: 0 },
    ),
    castYes: expectInteger(requireField(rec, 'castYes', path), `${path}.castYes`, { min: 0 }),
    castNo: expectInteger(requireField(rec, 'castNo', path), `${path}.castNo`, { min: 0 }),
    castAbstain: expectInteger(requireField(rec, 'castAbstain', path), `${path}.castAbstain`, {
      min: 0,
    }),
  };
}

function decodeLeadershipWire(
  value: unknown,
  path: string,
  expectedWorkspaceId?: WorkspaceId,
): OrganizationLeadershipWire {
  const rec = expectRecord(value, path);
  const workspaceId = parseWorkspaceId(
    requireField(rec, 'workspaceId', path),
    `${path}.workspaceId`,
  );
  assertWorkspaceCorrelation(workspaceId, expectedWorkspaceId, `${path}.workspaceId`);
  return {
    workspaceId,
    activityId: readNullable(rec, 'activityId', path, expectNonEmptyString),
    teamId: readNullable(rec, 'teamId', path, expectNonEmptyString),
    state: expectEnum(
      requireField(rec, 'state', path),
      `${path}.state`,
      ORGANIZATION_LEADERSHIP_STATES,
    ),
    leadershipRevision: expectInteger(
      requireField(rec, 'leadershipRevision', path),
      `${path}.leadershipRevision`,
      { min: 0 },
    ),
    leaderParticipationId: readNullable(rec, 'leaderParticipationId', path, expectNonEmptyString),
    leaderProfileId: readNullable(rec, 'leaderProfileId', path, expectNonEmptyString),
    leaderParticipantId: readNullable(rec, 'leaderParticipantId', path, expectNonEmptyString),
    leaderDisplayName: readNullable(rec, 'leaderDisplayName', path, expectString),
    stabilizationUntilMs: readNullable(rec, 'stabilizationUntilMs', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 0 }),
    ),
    updatedAtMs: expectInteger(requireField(rec, 'updatedAtMs', path), `${path}.updatedAtMs`, {
      min: 0,
    }),
    currentElection: readNullable(rec, 'currentElection', path, decodeElectionWire),
  };
}

function decodeReviewHistoryEntry(value: unknown, path: string): OrganizationReviewHistoryEntry {
  const rec = expectRecord(value, path);
  return {
    requestId: expectNonEmptyString(requireField(rec, 'requestId', path), `${path}.requestId`),
    electionId: expectNonEmptyString(requireField(rec, 'electionId', path), `${path}.electionId`),
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`, {
      min: 0,
    }),
    reasonPreview: expectString(requireField(rec, 'reasonPreview', path), `${path}.reasonPreview`),
    phase: expectNonEmptyString(requireField(rec, 'phase', path), `${path}.phase`),
  };
}

function decodeReviewHistoryPage(value: unknown, path: string): OrganizationReviewHistoryPage {
  const rec = expectRecord(value, path);
  return {
    entries: decodeArray(
      requireField(rec, 'entries', path),
      `${path}.entries`,
      decodeReviewHistoryEntry,
    ),
    nextCursor: readNullable(rec, 'nextCursor', path, expectNonEmptyString),
  };
}

export function decodeOrganizationLeadershipViewResponse(
  value: unknown,
  expectedWorkspaceId?: WorkspaceId,
): OrganizationLeadershipViewResponse {
  const path = 'orchestration.leadership';
  const rec = expectRecord(value, path);
  return {
    leadership: readNullable(rec, 'leadership', path, (inner, innerPath) =>
      decodeLeadershipWire(inner, innerPath, expectedWorkspaceId),
    ),
    reviewHistory: decodeReviewHistoryPage(
      requireField(rec, 'reviewHistory', path),
      `${path}.reviewHistory`,
    ),
  };
}

function decodeLeadershipReceipt(
  value: unknown,
  path: string,
  expectedWorkspaceId?: WorkspaceId,
): OrganizationLeadershipReceipt {
  const rec = expectRecord(value, path);
  const workspaceId = parseWorkspaceId(
    requireField(rec, 'workspaceId', path),
    `${path}.workspaceId`,
  );
  assertWorkspaceCorrelation(workspaceId, expectedWorkspaceId, `${path}.workspaceId`);
  return {
    workspaceId,
    activityId: readNullable(rec, 'activityId', path, expectNonEmptyString),
    teamId: readNullable(rec, 'teamId', path, expectNonEmptyString),
    state: expectEnum(
      requireField(rec, 'state', path),
      `${path}.state`,
      ORGANIZATION_LEADERSHIP_STATES,
    ),
    leaderParticipantId: readNullable(rec, 'leaderParticipantId', path, expectNonEmptyString),
    leadershipRevision: expectInteger(
      requireField(rec, 'leadershipRevision', path),
      `${path}.leadershipRevision`,
      { min: 0 },
    ),
    stabilizationUntilMs: readNullable(rec, 'stabilizationUntilMs', path, (inner, innerPath) =>
      expectInteger(inner, innerPath, { min: 0 }),
    ),
    updatedAtMs: expectInteger(requireField(rec, 'updatedAtMs', path), `${path}.updatedAtMs`, {
      min: 0,
    }),
  };
}

export function decodeOperatorLeadershipMutationResponse(
  value: unknown,
  expectedWorkspaceId?: WorkspaceId,
): OperatorLeadershipMutationResponse {
  const path = 'orchestration.leadershipMutation';
  const rec = expectRecord(value, path);
  return {
    record: decodeLeadershipReceipt(
      requireField(rec, 'record', path),
      `${path}.record`,
      expectedWorkspaceId,
    ),
    leadership: readNullable(rec, 'leadership', path, (inner, innerPath) =>
      decodeLeadershipWire(inner, innerPath, expectedWorkspaceId),
    ),
  };
}

function decodeWorkCreditSubjectScore(value: unknown, path: string): WorkCreditSubjectScore {
  const rec = expectRecord(value, path);
  return {
    kind: expectNonEmptyString(requireField(rec, 'kind', path), `${path}.kind`),
    subjectId: expectNonEmptyString(requireField(rec, 'subjectId', path), `${path}.subjectId`),
    profileId: readNullable(rec, 'profileId', path, expectNonEmptyString),
    sourceParticipantCount: expectInteger(
      requireField(rec, 'sourceParticipantCount', path),
      `${path}.sourceParticipantCount`,
      { min: 0 },
    ),
    totalCredits: expectInteger(requireField(rec, 'totalCredits', path), `${path}.totalCredits`),
    entryCount: expectInteger(requireField(rec, 'entryCount', path), `${path}.entryCount`, {
      min: 0,
    }),
  };
}

export function decodeWorkCreditScoreSnapshot(
  value: unknown,
  expectedWorkspaceId?: WorkspaceId,
): WorkCreditScoreSnapshot {
  const path = 'orchestration.workCredits';
  const rec = expectRecord(value, path);
  const workspaceId = parseWorkspaceId(
    requireField(rec, 'workspaceId', path),
    `${path}.workspaceId`,
  );
  assertWorkspaceCorrelation(workspaceId, expectedWorkspaceId, `${path}.workspaceId`);
  return {
    workspaceId,
    teamId: readNullable(rec, 'teamId', path, expectNonEmptyString),
    windowMs: expectInteger(requireField(rec, 'windowMs', path), `${path}.windowMs`, { min: 0 }),
    perSubject: decodeArray(
      requireField(rec, 'perSubject', path),
      `${path}.perSubject`,
      decodeWorkCreditSubjectScore,
    ),
    totalCredits: expectInteger(requireField(rec, 'totalCredits', path), `${path}.totalCredits`),
    subjectArithmeticMean: expectInteger(
      requireField(rec, 'subjectArithmeticMean', path),
      `${path}.subjectArithmeticMean`,
    ),
    subjectMeanRemainderNumerator: expectInteger(
      requireField(rec, 'subjectMeanRemainderNumerator', path),
      `${path}.subjectMeanRemainderNumerator`,
    ),
    meanSubjectCount: expectInteger(
      requireField(rec, 'meanSubjectCount', path),
      `${path}.meanSubjectCount`,
      { min: 0 },
    ),
    subjectTotalCredits: expectInteger(
      requireField(rec, 'subjectTotalCredits', path),
      `${path}.subjectTotalCredits`,
    ),
    unattributedCount: expectInteger(
      requireField(rec, 'unattributedCount', path),
      `${path}.unattributedCount`,
      { min: 0 },
    ),
    fulfillmentCompleted: expectInteger(
      requireField(rec, 'fulfillmentCompleted', path),
      `${path}.fulfillmentCompleted`,
      { min: 0 },
    ),
    fulfillmentEvaluated: expectInteger(
      requireField(rec, 'fulfillmentEvaluated', path),
      `${path}.fulfillmentEvaluated`,
      { min: 0 },
    ),
  };
}
