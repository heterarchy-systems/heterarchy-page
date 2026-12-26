import { decodeArray, decodeStringList, enumOf, expectBoolean, expectInteger, expectNonEmptyString, expectOptionalField, expectRecord, expectString, field, listOf, nonNegativeInt, nullableField, nullableOf, optionalNullableField, positiveInt, requireField } from '../../../shared/decode';
import { decodeOptionalDagRunExecutionContractFields } from '../../../shared/executionContracts';
import { parseDagRunEventId, parseDagRunEventSeq, parseDagRunId, parseDagRunMemberId, parseDagRunPanelId, parseDagRunRevision, parseDagRunVerdictId, parseLocationId, parseLocationRevision, parseProfileId, parseRequestId, parseScopeRevision, parseSnapshotId, parseWorkspaceId, parseWorkspaceRevision } from '../../../shared/ids';
import { decodeOptionalUsageReceipt } from '../dagConvergenceDecoders';
import { decodeExecutionPreference } from '../profileDecoders';
import { DAG_RUN_DRIVER_STATUSES, DAG_RUN_EVENT_AUTHOR_KINDS, DAG_RUN_MEMBER_STATES, DAG_RUN_PANEL_SEAT_KINDS, DAG_RUN_ROLE_KINDS, DAG_RUN_STATES, DAG_RUN_TERMINAL_DISPOSITIONS, DAG_RUN_VERDICT_OUTCOMES, DAG_RUN_WORKSPACE_MODES, FORGE_PRINCIPAL_KINDS } from './enumVocab';
import type { DagRun, DagRunConvergenceGate, DagRunDriverStatus, DagRunEvent, DagRunMember, DagRunTerminalDisposition, DagRunVerdict, DagRunVerificationPanel, RegisteredWorkspaceScope } from '../types';

export function decodeRegisteredWorkspaceScope(
  value: unknown,
  path: string,
): RegisteredWorkspaceScope {
  const rec = expectRecord(value, path);
  return {
    workspaceId: field(rec, 'workspaceId', path, parseWorkspaceId),
    locationId: field(rec, 'locationId', path, parseLocationId),
    locationRevision: field(rec, 'locationRevision', path, parseLocationRevision),
    workspaceRevision: field(rec, 'workspaceRevision', path, parseWorkspaceRevision),
    locator: field(rec, 'locator', path, expectString),
    active: field(rec, 'active', path, expectBoolean),
    revision: field(rec, 'revision', path, parseScopeRevision),
    generation: field(rec, 'generation', path, nonNegativeInt),
    updatedAtMs: field(rec, 'updatedAtMs', path, nonNegativeInt),
    replayed: field(rec, 'replayed', path, expectBoolean),
  };
}

export function decodeWorkspaceScopeList(value: unknown): readonly RegisteredWorkspaceScope[] {
  return decodeArray(value, 'orchestration.scopes', decodeRegisteredWorkspaceScope);
}

export function decodeDagRun(value: unknown, path: string): DagRun {
  const rec = expectRecord(value, path);
  return {
    dagRunId: field(rec, 'dagRunId', path, parseDagRunId),
    workspaceId: field(rec, 'workspaceId', path, parseWorkspaceId),
    title: field(rec, 'title', path, expectString),
    state: field(rec, 'state', path, enumOf(DAG_RUN_STATES)),
    maxMembers: field(rec, 'maxMembers', path, positiveInt),
    maxSpawnDepth: expectInteger(
      requireField(rec, 'maxSpawnDepth', path),
      `${path}.maxSpawnDepth`,
      { min: 0, max: 255 },
    ),
    maxTotalTurns: field(rec, 'maxTotalTurns', path, positiveInt),
    totalTurnsUsed: field(rec, 'totalTurnsUsed', path, nonNegativeInt),
    requiredVerifierQuorum: field(rec, 'requiredVerifierQuorum', path, positiveInt),
    baselineCommitOid: field(rec, 'baselineCommitOid', path, expectString),
    baselineTreeBlake3Hex: field(rec, 'baselineTreeBlake3Hex', path, expectString),
    convergedCommitOid: nullableField(rec, 'convergedCommitOid', path, expectString),
    convergedTreeBlake3Hex: nullableField(rec, 'convergedTreeBlake3Hex', path, expectString),
    convergedDiffDigestHex: nullableField(rec, 'convergedDiffDigestHex', path, expectString),
    settlementRequestId: nullableField(rec, 'settlementRequestId', path, parseRequestId),
    revision: field(rec, 'revision', path, parseDagRunRevision),
    createdAtMs: field(rec, 'createdAtMs', path, expectInteger),
    updatedAtMs: field(rec, 'updatedAtMs', path, expectInteger),
    replayed: field(rec, 'replayed', path, expectBoolean),
    ...(() => {
      const excludedModels = expectOptionalField(rec, 'excludedModels', path, decodeStringList);
      return excludedModels !== undefined ? { excludedModels } : {};
    })(),
    ...decodeOptionalDagRunExecutionContractFields(rec, path),
    teamId: optionalNullableField(rec, 'teamId', path, expectString),
    organizationId: optionalNullableField(rec, 'organizationId', path, expectString),
  };
}

export function decodeDagRunList(value: unknown): readonly DagRun[] {
  const rec = expectRecord(value, 'dagRun.runs');
  return field(rec, 'runs', 'dagRun.runs', listOf(decodeDagRun));
}

export function decodeDagRunMember(value: unknown, path: string): DagRunMember {
  const rec = expectRecord(value, path);
  const idRec = field(rec, 'identity', path, expectRecord);
  const principalRec = field(idRec, 'principal', `${path}.identity`, expectRecord);
  const executionPreference = expectOptionalField(rec, 'executionPreference', path, nullableOf(decodeExecutionPreference));
  const queuedWakeSeq = expectOptionalField(rec, 'queuedWakeSeq', path, parseDagRunEventSeq);
  const latestSnapshotId = expectOptionalField(rec, 'latestSnapshotId', path, nullableOf(parseSnapshotId));
  const latestSnapshotAttempt = expectOptionalField(rec, 'latestSnapshotAttempt', path, nullableOf(positiveInt));
  const usageReceipt = decodeOptionalUsageReceipt(rec, path);

  return {
    memberId: field(rec, 'memberId', path, parseDagRunMemberId),
    dagRunId: field(rec, 'dagRunId', path, parseDagRunId),
    workspaceId: field(rec, 'workspaceId', path, parseWorkspaceId),
    rosterName: field(rec, 'rosterName', path, expectString),
    roleKind: field(rec, 'roleKind', path, enumOf(DAG_RUN_ROLE_KINDS)),
    parentMemberId: nullableField(rec, 'parentMemberId', path, parseDagRunMemberId),
    spawnDepth: expectInteger(requireField(rec, 'spawnDepth', path), `${path}.spawnDepth`, {
      min: 0,
      max: 255,
    }),
    workspaceMode: field(rec, 'workspaceMode', path, enumOf(DAG_RUN_WORKSPACE_MODES)),
    worktreePath: nullableField(rec, 'worktreePath', path, expectString),
    memberState: field(rec, 'memberState', path, enumOf(DAG_RUN_MEMBER_STATES)),
    identity: {
      profileId: field(idRec, 'profileId', `${path}.identity`, parseProfileId),
      participantId: field(idRec, 'participantId', `${path}.identity`, expectNonEmptyString),
      principal: {
        kind: field(principalRec, 'kind', `${path}.identity.principal`, enumOf(FORGE_PRINCIPAL_KINDS)),
        id: field(principalRec, 'id', `${path}.identity.principal`, expectString),
      },
    },
    ...(executionPreference !== undefined ? { executionPreference } : {}),
    committedSeenSeq: field(rec, 'committedSeenSeq', path, parseDagRunEventSeq),
    inflightTargetSeq: field(rec, 'inflightTargetSeq', path, parseDagRunEventSeq),
    ...(queuedWakeSeq !== undefined ? { queuedWakeSeq } : {}),
    activeSnapshotId: nullableField(rec, 'activeSnapshotId', path, parseSnapshotId),
    ...(latestSnapshotId !== undefined ? { latestSnapshotId } : {}),
    ...(latestSnapshotAttempt !== undefined ? { latestSnapshotAttempt } : {}),
    attemptEpoch: field(rec, 'attemptEpoch', path, nonNegativeInt),
    turnsUsed: field(rec, 'turnsUsed', path, nonNegativeInt),
    lastOutputCommitOid: nullableField(rec, 'lastOutputCommitOid', path, expectString),
    lastOutputTreeBlake3Hex: nullableField(rec, 'lastOutputTreeBlake3Hex', path, expectString),
    ...(usageReceipt !== undefined ? { usageReceipt } : {}),
    createdAtMs: field(rec, 'createdAtMs', path, expectInteger),
    updatedAtMs: field(rec, 'updatedAtMs', path, expectInteger),
  };
}

export function decodeDagRunEvent(value: unknown, path: string): DagRunEvent {
  const rec = expectRecord(value, path);
  return {
    eventId: field(rec, 'eventId', path, parseDagRunEventId),
    workspaceId: field(rec, 'workspaceId', path, parseWorkspaceId),
    dagRunId: field(rec, 'dagRunId', path, parseDagRunId),
    seq: field(rec, 'seq', path, parseDagRunEventSeq),
    authorKind: field(rec, 'authorKind', path, enumOf(DAG_RUN_EVENT_AUTHOR_KINDS)),
    authorMemberId: nullableField(rec, 'authorMemberId', path, parseDagRunMemberId),
    authorName: field(rec, 'authorName', path, expectString),
    authorEpoch: nullableField(rec, 'authorEpoch', path, nonNegativeInt),
    body: field(rec, 'body', path, expectString),
    createdAtMs: field(rec, 'createdAtMs', path, expectInteger),
  };
}

export function decodeDagRunVerdict(value: unknown, path: string): DagRunVerdict {
  const rec = expectRecord(value, path);
  return {
    verdictId: field(rec, 'verdictId', path, parseDagRunVerdictId),
    requestId: field(rec, 'requestId', path, parseRequestId),
    panelId: field(rec, 'panelId', path, parseDagRunPanelId),
    dagRunId: field(rec, 'dagRunId', path, parseDagRunId),
    verifierMemberId: field(rec, 'verifierMemberId', path, parseDagRunMemberId),
    outcome: field(rec, 'outcome', path, enumOf(DAG_RUN_VERDICT_OUTCOMES)),
    reviewedDiffDigestHex: field(rec, 'reviewedDiffDigestHex', path, expectString),
    rationale: field(rec, 'rationale', path, expectString),
    recordedAtMs: field(rec, 'recordedAtMs', path, expectInteger),
    replayed: field(rec, 'replayed', path, expectBoolean),
  };
}

export function decodeDagRunVerificationPanel(value: unknown, path: string): DagRunVerificationPanel {
  const rec = expectRecord(value, path);
  return {
    panelId: field(rec, 'panelId', path, parseDagRunPanelId),
    dagRunId: field(rec, 'dagRunId', path, parseDagRunId),
    workspaceId: field(rec, 'workspaceId', path, parseWorkspaceId),
    requiredQuorum: field(rec, 'requiredQuorum', path, positiveInt),
    autoCreated: field(rec, 'autoCreated', path, expectBoolean),
    seats: field(rec, 'seats', path, listOf((raw, p) => {
      const seat = expectRecord(raw, p);
      return {
        memberId: field(seat, 'memberId', p, parseDagRunMemberId),
        seatKind: field(seat, 'seatKind', p, enumOf(DAG_RUN_PANEL_SEAT_KINDS)),
        assignedAtMs: field(seat, 'assignedAtMs', p, expectInteger),
      };
    })),
    createdAtMs: field(rec, 'createdAtMs', path, expectInteger),
    replayed: field(rec, 'replayed', path, expectBoolean),
  };
}

export function decodeDagRunConvergenceGate(value: unknown, path: string): DagRunConvergenceGate {
  const rec = expectRecord(value, path);
  return {
    panelId: field(rec, 'panelId', path, parseDagRunPanelId),
    dagRunId: field(rec, 'dagRunId', path, parseDagRunId),
    convergedDiffDigestHex: field(rec, 'convergedDiffDigestHex', path, expectString),
    requiredQuorum: field(rec, 'requiredQuorum', path, positiveInt),
    acceptedVerdicts: field(rec, 'acceptedVerdicts', path, listOf(decodeDagRunVerdict)),
  };
}

export function decodeOptionalDriverStatus(
  rec: Record<string, unknown>,
  path: string,
): DagRunDriverStatus | undefined {
  const raw = expectOptionalField(rec, 'driverStatus', path, nullableOf(enumOf(DAG_RUN_DRIVER_STATUSES)));
  return raw ?? undefined;
}

export function decodeOptionalTerminalDisposition(
  rec: Record<string, unknown>,
  path: string,
): DagRunTerminalDisposition | null | undefined {
  return expectOptionalField(rec, 'terminalDisposition', path, nullableOf(enumOf(DAG_RUN_TERMINAL_DISPOSITIONS)));
}

export function decodeOptionalTerminalSummary(
  rec: Record<string, unknown>,
  path: string,
): string | null | undefined {
  return expectOptionalField(rec, 'terminalSummary', path, nullableOf(expectString));
}
