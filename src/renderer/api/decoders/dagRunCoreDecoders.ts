// Domain decoders (dagRunCoreDecoders) — split from src/renderer/api/decoders.ts.

import { decodeArray, expectBoolean, expectEnum, expectInteger, expectNonEmptyString, expectNullable, expectOptionalField, expectRecord, expectString, requireField } from '../../../shared/decode';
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
    workspaceId: parseWorkspaceId(
      requireField(rec, 'workspaceId', path),
      `${path}.workspaceId`,
    ),
    locationId: parseLocationId(requireField(rec, 'locationId', path), `${path}.locationId`),
    locationRevision: parseLocationRevision(
      requireField(rec, 'locationRevision', path),
      `${path}.locationRevision`,
    ),
    workspaceRevision: parseWorkspaceRevision(
      requireField(rec, 'workspaceRevision', path),
      `${path}.workspaceRevision`,
    ),
    locator: expectString(requireField(rec, 'locator', path), `${path}.locator`),
    active: expectBoolean(requireField(rec, 'active', path), `${path}.active`),
    revision: parseScopeRevision(requireField(rec, 'revision', path), `${path}.revision`),
    generation: expectInteger(requireField(rec, 'generation', path), `${path}.generation`, {
      min: 0,
    }),
    updatedAtMs: expectInteger(requireField(rec, 'updatedAtMs', path), `${path}.updatedAtMs`, {
      min: 0,
    }),
    replayed: expectBoolean(requireField(rec, 'replayed', path), `${path}.replayed`),
  };
}

export function decodeWorkspaceScopeList(value: unknown): readonly RegisteredWorkspaceScope[] {
  return decodeArray(value, 'orchestration.scopes', decodeRegisteredWorkspaceScope);
}

export function decodeDagRun(value: unknown, path: string): DagRun {
  const rec = expectRecord(value, path);
  return {
    dagRunId: parseDagRunId(requireField(rec, 'dagRunId', path), `${path}.dagRunId`),
    workspaceId: parseWorkspaceId(
      requireField(rec, 'workspaceId', path),
      `${path}.workspaceId`,
    ),
    title: expectString(requireField(rec, 'title', path), `${path}.title`),
    state: expectEnum(requireField(rec, 'state', path), `${path}.state`, DAG_RUN_STATES),
    maxMembers: expectInteger(requireField(rec, 'maxMembers', path), `${path}.maxMembers`, {
      min: 1,
    }),
    maxSpawnDepth: expectInteger(
      requireField(rec, 'maxSpawnDepth', path),
      `${path}.maxSpawnDepth`,
      { min: 0, max: 255 },
    ),
    maxTotalTurns: expectInteger(
      requireField(rec, 'maxTotalTurns', path),
      `${path}.maxTotalTurns`,
      { min: 1 },
    ),
    totalTurnsUsed: expectInteger(
      requireField(rec, 'totalTurnsUsed', path),
      `${path}.totalTurnsUsed`,
      { min: 0 },
    ),
    requiredVerifierQuorum: expectInteger(
      requireField(rec, 'requiredVerifierQuorum', path),
      `${path}.requiredVerifierQuorum`,
      { min: 1 },
    ),
    baselineCommitOid: expectString(
      requireField(rec, 'baselineCommitOid', path),
      `${path}.baselineCommitOid`,
    ),
    baselineTreeBlake3Hex: expectString(
      requireField(rec, 'baselineTreeBlake3Hex', path),
      `${path}.baselineTreeBlake3Hex`,
    ),
    convergedCommitOid: expectNullable(
      requireField(rec, 'convergedCommitOid', path),
      `${path}.convergedCommitOid`,
      expectString,
    ),
    convergedTreeBlake3Hex: expectNullable(
      requireField(rec, 'convergedTreeBlake3Hex', path),
      `${path}.convergedTreeBlake3Hex`,
      expectString,
    ),
    convergedDiffDigestHex: expectNullable(
      requireField(rec, 'convergedDiffDigestHex', path),
      `${path}.convergedDiffDigestHex`,
      expectString,
    ),
    settlementRequestId: expectNullable(
      requireField(rec, 'settlementRequestId', path),
      `${path}.settlementRequestId`,
      (v, p) => parseRequestId(v, p),
    ),
    revision: parseDagRunRevision(requireField(rec, 'revision', path), `${path}.revision`),
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`),
    updatedAtMs: expectInteger(requireField(rec, 'updatedAtMs', path), `${path}.updatedAtMs`),
    replayed: expectBoolean(requireField(rec, 'replayed', path), `${path}.replayed`),
    ...(() => {
      const excludedModels = expectOptionalField(rec, 'excludedModels', path, (v, p) =>
        decodeArray(v, p, expectString),
      );
      return excludedModels !== undefined ? { excludedModels } : {};
    })(),
    ...decodeOptionalDagRunExecutionContractFields(rec, path),
    teamId:
      expectOptionalField(rec, 'teamId', path, (v, p) => expectNullable(v, p, expectString)) ??
      null,
    organizationId:
      expectOptionalField(rec, 'organizationId', path, (v, p) => expectNullable(v, p, expectString)) ??
      null,
  };
}

export function decodeDagRunList(value: unknown): readonly DagRun[] {
  const rec = expectRecord(value, 'dagRun.runs');
  return decodeArray(requireField(rec, 'runs', 'dagRun.runs'), 'dagRun.runs.runs', decodeDagRun);
}

export function decodeDagRunMember(value: unknown, path: string): DagRunMember {
  const rec = expectRecord(value, path);
  const idRec = expectRecord(requireField(rec, 'identity', path), `${path}.identity`);
  const principalRec = expectRecord(
    requireField(idRec, 'principal', `${path}.identity`),
    `${path}.identity.principal`,
  );
  const executionPreference = expectOptionalField(rec, 'executionPreference', path, (v, p) =>
    expectNullable(v, p, decodeExecutionPreference),
  );
  const queuedWakeSeq = expectOptionalField(rec, 'queuedWakeSeq', path, (v, p) =>
    parseDagRunEventSeq(v, p),
  );
  const latestSnapshotId = expectOptionalField(rec, 'latestSnapshotId', path, (v, p) =>
    expectNullable(v, p, (sv, sp) => parseSnapshotId(sv, sp)),
  );
  const latestSnapshotAttempt = expectOptionalField(rec, 'latestSnapshotAttempt', path, (v, p) =>
    expectNullable(v, p, (nv, np) => expectInteger(nv, np, { min: 1 })),
  );
  const usageReceipt = decodeOptionalUsageReceipt(rec, path);

  return {
    memberId: parseDagRunMemberId(requireField(rec, 'memberId', path), `${path}.memberId`),
    dagRunId: parseDagRunId(requireField(rec, 'dagRunId', path), `${path}.dagRunId`),
    workspaceId: parseWorkspaceId(
      requireField(rec, 'workspaceId', path),
      `${path}.workspaceId`,
    ),
    rosterName: expectString(requireField(rec, 'rosterName', path), `${path}.rosterName`),
    roleKind: expectEnum(
      requireField(rec, 'roleKind', path),
      `${path}.roleKind`,
      DAG_RUN_ROLE_KINDS,
    ),
    parentMemberId: expectNullable(
      requireField(rec, 'parentMemberId', path),
      `${path}.parentMemberId`,
      (v, p) => parseDagRunMemberId(v, p),
    ),
    spawnDepth: expectInteger(requireField(rec, 'spawnDepth', path), `${path}.spawnDepth`, {
      min: 0,
      max: 255,
    }),
    workspaceMode: expectEnum(
      requireField(rec, 'workspaceMode', path),
      `${path}.workspaceMode`,
      DAG_RUN_WORKSPACE_MODES,
    ),
    worktreePath: expectNullable(
      requireField(rec, 'worktreePath', path),
      `${path}.worktreePath`,
      expectString,
    ),
    memberState: expectEnum(
      requireField(rec, 'memberState', path),
      `${path}.memberState`,
      DAG_RUN_MEMBER_STATES,
    ),
    identity: {
      profileId: parseProfileId(
        requireField(idRec, 'profileId', `${path}.identity`),
        `${path}.identity.profileId`,
      ),
      participantId: expectNonEmptyString(
        requireField(idRec, 'participantId', `${path}.identity`),
        `${path}.identity.participantId`,
      ),
      principal: {
        kind: expectEnum(
          requireField(principalRec, 'kind', `${path}.identity.principal`),
          `${path}.identity.principal.kind`,
          FORGE_PRINCIPAL_KINDS,
        ),
        id: expectString(
          requireField(principalRec, 'id', `${path}.identity.principal`),
          `${path}.identity.principal.id`,
        ),
      },
    },
    ...(executionPreference !== undefined ? { executionPreference } : {}),
    committedSeenSeq: parseDagRunEventSeq(
      requireField(rec, 'committedSeenSeq', path),
      `${path}.committedSeenSeq`,
    ),
    inflightTargetSeq: parseDagRunEventSeq(
      requireField(rec, 'inflightTargetSeq', path),
      `${path}.inflightTargetSeq`,
    ),
    ...(queuedWakeSeq !== undefined ? { queuedWakeSeq } : {}),
    activeSnapshotId: expectNullable(
      requireField(rec, 'activeSnapshotId', path),
      `${path}.activeSnapshotId`,
      (v, p) => parseSnapshotId(v, p),
    ),
    ...(latestSnapshotId !== undefined ? { latestSnapshotId } : {}),
    ...(latestSnapshotAttempt !== undefined ? { latestSnapshotAttempt } : {}),
    attemptEpoch: expectInteger(requireField(rec, 'attemptEpoch', path), `${path}.attemptEpoch`, {
      min: 0,
    }),
    turnsUsed: expectInteger(requireField(rec, 'turnsUsed', path), `${path}.turnsUsed`, {
      min: 0,
    }),
    lastOutputCommitOid: expectNullable(
      requireField(rec, 'lastOutputCommitOid', path),
      `${path}.lastOutputCommitOid`,
      expectString,
    ),
    lastOutputTreeBlake3Hex: expectNullable(
      requireField(rec, 'lastOutputTreeBlake3Hex', path),
      `${path}.lastOutputTreeBlake3Hex`,
      expectString,
    ),
    ...(usageReceipt !== undefined ? { usageReceipt } : {}),
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`),
    updatedAtMs: expectInteger(requireField(rec, 'updatedAtMs', path), `${path}.updatedAtMs`),
  };
}

export function decodeDagRunEvent(value: unknown, path: string): DagRunEvent {
  const rec = expectRecord(value, path);
  return {
    eventId: parseDagRunEventId(requireField(rec, 'eventId', path), `${path}.eventId`),
    workspaceId: parseWorkspaceId(
      requireField(rec, 'workspaceId', path),
      `${path}.workspaceId`,
    ),
    dagRunId: parseDagRunId(requireField(rec, 'dagRunId', path), `${path}.dagRunId`),
    seq: parseDagRunEventSeq(requireField(rec, 'seq', path), `${path}.seq`),
    authorKind: expectEnum(
      requireField(rec, 'authorKind', path),
      `${path}.authorKind`,
      DAG_RUN_EVENT_AUTHOR_KINDS,
    ),
    authorMemberId: expectNullable(
      requireField(rec, 'authorMemberId', path),
      `${path}.authorMemberId`,
      (v, p) => parseDagRunMemberId(v, p),
    ),
    authorName: expectString(requireField(rec, 'authorName', path), `${path}.authorName`),
    authorEpoch: expectNullable(
      requireField(rec, 'authorEpoch', path),
      `${path}.authorEpoch`,
      (v, p) => expectInteger(v, p, { min: 0 }),
    ),
    body: expectString(requireField(rec, 'body', path), `${path}.body`),
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`),
  };
}

export function decodeDagRunVerdict(value: unknown, path: string): DagRunVerdict {
  const rec = expectRecord(value, path);
  return {
    verdictId: parseDagRunVerdictId(requireField(rec, 'verdictId', path), `${path}.verdictId`),
    requestId: parseRequestId(requireField(rec, 'requestId', path), `${path}.requestId`),
    panelId: parseDagRunPanelId(requireField(rec, 'panelId', path), `${path}.panelId`),
    dagRunId: parseDagRunId(requireField(rec, 'dagRunId', path), `${path}.dagRunId`),
    verifierMemberId: parseDagRunMemberId(
      requireField(rec, 'verifierMemberId', path),
      `${path}.verifierMemberId`,
    ),
    outcome: expectEnum(
      requireField(rec, 'outcome', path),
      `${path}.outcome`,
      DAG_RUN_VERDICT_OUTCOMES,
    ),
    reviewedDiffDigestHex: expectString(
      requireField(rec, 'reviewedDiffDigestHex', path),
      `${path}.reviewedDiffDigestHex`,
    ),
    rationale: expectString(requireField(rec, 'rationale', path), `${path}.rationale`),
    recordedAtMs: expectInteger(requireField(rec, 'recordedAtMs', path), `${path}.recordedAtMs`),
    replayed: expectBoolean(requireField(rec, 'replayed', path), `${path}.replayed`),
  };
}

export function decodeDagRunVerificationPanel(value: unknown, path: string): DagRunVerificationPanel {
  const rec = expectRecord(value, path);
  return {
    panelId: parseDagRunPanelId(requireField(rec, 'panelId', path), `${path}.panelId`),
    dagRunId: parseDagRunId(requireField(rec, 'dagRunId', path), `${path}.dagRunId`),
    workspaceId: parseWorkspaceId(
      requireField(rec, 'workspaceId', path),
      `${path}.workspaceId`,
    ),
    requiredQuorum: expectInteger(
      requireField(rec, 'requiredQuorum', path),
      `${path}.requiredQuorum`,
      { min: 1 },
    ),
    autoCreated: expectBoolean(requireField(rec, 'autoCreated', path), `${path}.autoCreated`),
    seats: decodeArray(requireField(rec, 'seats', path), `${path}.seats`, (raw, p) => {
      const seat = expectRecord(raw, p);
      return {
        memberId: parseDagRunMemberId(requireField(seat, 'memberId', p), `${p}.memberId`),
        seatKind: expectEnum(
          requireField(seat, 'seatKind', p),
          `${p}.seatKind`,
          DAG_RUN_PANEL_SEAT_KINDS,
        ),
        assignedAtMs: expectInteger(
          requireField(seat, 'assignedAtMs', p),
          `${p}.assignedAtMs`,
        ),
      };
    }),
    createdAtMs: expectInteger(requireField(rec, 'createdAtMs', path), `${path}.createdAtMs`),
    replayed: expectBoolean(requireField(rec, 'replayed', path), `${path}.replayed`),
  };
}

export function decodeDagRunConvergenceGate(value: unknown, path: string): DagRunConvergenceGate {
  const rec = expectRecord(value, path);
  return {
    panelId: parseDagRunPanelId(requireField(rec, 'panelId', path), `${path}.panelId`),
    dagRunId: parseDagRunId(requireField(rec, 'dagRunId', path), `${path}.dagRunId`),
    convergedDiffDigestHex: expectString(
      requireField(rec, 'convergedDiffDigestHex', path),
      `${path}.convergedDiffDigestHex`,
    ),
    requiredQuorum: expectInteger(
      requireField(rec, 'requiredQuorum', path),
      `${path}.requiredQuorum`,
      { min: 1 },
    ),
    acceptedVerdicts: decodeArray(
      requireField(rec, 'acceptedVerdicts', path),
      `${path}.acceptedVerdicts`,
      decodeDagRunVerdict,
    ),
  };
}

export function decodeOptionalDriverStatus(
  rec: Record<string, unknown>,
  path: string,
): DagRunDriverStatus | undefined {
  const raw = expectOptionalField(rec, 'driverStatus', path, (v, p) =>
    expectNullable(v, p, (sv, sp) => expectEnum(sv, sp, DAG_RUN_DRIVER_STATUSES)),
  );
  return raw ?? undefined;
}

export function decodeOptionalTerminalDisposition(
  rec: Record<string, unknown>,
  path: string,
): DagRunTerminalDisposition | null | undefined {
  return expectOptionalField(rec, 'terminalDisposition', path, (v, p) =>
    expectNullable(v, p, (sv, sp) => expectEnum(sv, sp, DAG_RUN_TERMINAL_DISPOSITIONS)),
  );
}

export function decodeOptionalTerminalSummary(
  rec: Record<string, unknown>,
  path: string,
): string | null | undefined {
  return expectOptionalField(rec, 'terminalSummary', path, (v, p) =>
    expectNullable(v, p, expectString),
  );
}
