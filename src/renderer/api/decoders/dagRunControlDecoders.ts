// Domain decoders (dagRunControlDecoders) — split from src/renderer/api/decoders.ts.

import { decodeArray, expectBoolean, expectEnum, expectNullable, expectOptionalField, expectRecord, requireField } from '../../../shared/decode';
import { parseDagRunEventSeq, parseDagRunId, parseDagRunMemberId, parseWorkspaceId } from '../../../shared/ids';
import { decodeConvergenceLoopSpec, decodeConvergenceRoundRecord, decodeEdgeDispatchedPromptReceipt } from '../dagConvergenceDecoders';
import { decodeDagRunAcceptanceCriteria } from '../dagRunAcceptanceCriteria';
import { decodeDagRunEscalation, decodeDagSettlementMode, decodeSettlementQualityKind } from '../dagRunEscalationDecoders';
import { decodeDagRun, decodeDagRunConvergenceGate, decodeDagRunEvent, decodeDagRunMember, decodeDagRunVerdict, decodeDagRunVerificationPanel, decodeOptionalDriverStatus, decodeOptionalTerminalDisposition, decodeOptionalTerminalSummary } from './dagRunCoreDecoders';
import { DAG_RUN_DRIVER_STATUSES } from './enumVocab';
import { requireCorrelation } from './envelopeHelpers';
import type { DagRunId, WorkspaceId } from '../../../shared/ids';
import type { ConvergeDagRunResponse, DagRunDriverControlResponse, DagRunEventsPage, DagRunInspection, DeleteDagRunResponse, LaunchDagRunResponse, PostDagRunEventResponse } from '../types';

export function decodeLaunchDagRunResponse(
  value: unknown,
  expectedWorkspaceId?: WorkspaceId,
): LaunchDagRunResponse {
  const path = 'orchestration.dagRun.launch';
  const rec = expectRecord(value, path);
  const run = decodeDagRun(requireField(rec, 'run', path), `${path}.run`);
  const members = decodeArray(requireField(rec, 'members', path), `${path}.members`, decodeDagRunMember);
  const driverStatus = expectEnum(requireField(rec, 'driverStatus', path), `${path}.driverStatus`, DAG_RUN_DRIVER_STATUSES);
  const replayed = expectBoolean(requireField(rec, 'replayed', path), `${path}.replayed`);
  if (expectedWorkspaceId !== undefined) {
    requireCorrelation(run.workspaceId, expectedWorkspaceId, `${path}.run.workspaceId`);
  }
  for (let i = 0; i < members.length; i += 1) {
    const member = members[i];
    if (member !== undefined) {
      requireCorrelation(member.dagRunId, run.dagRunId, `${path}.members[${String(i)}].dagRunId`);
      requireCorrelation(member.workspaceId, run.workspaceId, `${path}.members[${String(i)}].workspaceId`);
    }
  }
  return { run, members, driverStatus, replayed };
}

export function decodeDagRunDriverControlResponse(
  value: unknown,
  expected: { readonly workspaceId: WorkspaceId; readonly dagRunId: DagRunId; readonly path: string },
): DagRunDriverControlResponse {
  const { workspaceId, dagRunId, path } = expected;
  const rec = expectRecord(value, path);
  const run = decodeDagRun(requireField(rec, 'run', path), `${path}.run`);
  const members = decodeArray(requireField(rec, 'members', path), `${path}.members`, decodeDagRunMember);
  const driverStatus = expectEnum(requireField(rec, 'driverStatus', path), `${path}.driverStatus`, DAG_RUN_DRIVER_STATUSES);
  const terminalDisposition = decodeOptionalTerminalDisposition(rec, path);
  const terminalSummary = decodeOptionalTerminalSummary(rec, path);
  requireCorrelation(run.workspaceId, workspaceId, `${path}.run.workspaceId`);
  requireCorrelation(run.dagRunId, dagRunId, `${path}.run.dagRunId`);
  for (let i = 0; i < members.length; i += 1) {
    const member = members[i];
    if (member !== undefined) {
      requireCorrelation(member.dagRunId, dagRunId, `${path}.members[${String(i)}].dagRunId`);
    }
  }
  return {
    run,
    members,
    driverStatus,
    ...(terminalDisposition !== undefined ? { terminalDisposition } : {}),
    ...(terminalSummary !== undefined ? { terminalSummary } : {}),
  };
}

export function decodeDagRunInspection(value: unknown, path = 'dagRun.inspection'): DagRunInspection {
  const rec = expectRecord(value, path);
  const driverStatus = decodeOptionalDriverStatus(rec, path);
  const terminalDisposition = decodeOptionalTerminalDisposition(rec, path);
  const terminalSummary = decodeOptionalTerminalSummary(rec, path);
  const convergenceLoop = expectOptionalField(rec, 'convergenceLoop', path, (v, p) =>
    expectNullable(v, p, decodeConvergenceLoopSpec),
  );
  const convergenceRounds = expectOptionalField(rec, 'convergenceRounds', path, (v, p) =>
    decodeArray(v, p, decodeConvergenceRoundRecord),
  );
  const promptReceipts = expectOptionalField(rec, 'promptReceipts', path, (v, p) =>
    decodeArray(v, p, decodeEdgeDispatchedPromptReceipt),
  );
  const settlementMode = expectOptionalField(rec, 'settlementMode', path, (v, p) =>
    expectNullable(v, p, decodeDagSettlementMode),
  );
  const settlementQuality = expectOptionalField(rec, 'settlementQuality', path, (v, p) =>
    expectNullable(v, p, decodeSettlementQualityKind),
  );
  const activeEscalation = expectOptionalField(rec, 'activeEscalation', path, (v, p) =>
    expectNullable(v, p, decodeDagRunEscalation),
  );
  return {
    run: decodeDagRun(requireField(rec, 'run', path), `${path}.run`),
    members: decodeArray(requireField(rec, 'members', path), `${path}.members`, decodeDagRunMember),
    verificationPanel: expectNullable(
      requireField(rec, 'verificationPanel', path),
      `${path}.verificationPanel`,
      decodeDagRunVerificationPanel,
    ),
    verdicts: decodeArray(
      requireField(rec, 'verdicts', path),
      `${path}.verdicts`,
      decodeDagRunVerdict,
    ),
    ...(driverStatus !== undefined ? { driverStatus } : {}),
    ...(terminalDisposition !== undefined ? { terminalDisposition } : {}),
    ...(terminalSummary !== undefined ? { terminalSummary } : {}),
    acceptanceCriteria: decodeDagRunAcceptanceCriteria(rec, path),
    ...(settlementMode !== undefined ? { settlementMode } : {}),
    ...(settlementQuality !== undefined ? { settlementQuality } : {}),
    ...(activeEscalation !== undefined ? { activeEscalation } : {}),
    ...(convergenceLoop !== undefined ? { convergenceLoop } : {}),
    ...(convergenceRounds !== undefined ? { convergenceRounds } : {}),
    ...(promptReceipts !== undefined ? { promptReceipts } : {}),
  };
}

export function decodeDagRunEventsPage(value: unknown): DagRunEventsPage {
  const path = 'dagRun.eventsPage';
  const rec = expectRecord(value, path);
  return {
    events: decodeArray(
      requireField(rec, 'events', path),
      `${path}.events`,
      decodeDagRunEvent,
    ),
    nextAfterSeq: expectNullable(
      requireField(rec, 'nextAfterSeq', path),
      `${path}.nextAfterSeq`,
      (v, p) => parseDagRunEventSeq(v, p),
    ),
    hasMore: expectBoolean(requireField(rec, 'hasMore', path), `${path}.hasMore`),
  };
}

export function decodePostDagRunEventResponse(value: unknown): PostDagRunEventResponse {
  const path = 'dagRun.postEvent';
  const rec = expectRecord(value, path);
  return {
    event: decodeDagRunEvent(requireField(rec, 'event', path), `${path}.event`),
    wokenMemberIds: decodeArray(
      requireField(rec, 'wokenMemberIds', path),
      `${path}.wokenMemberIds`,
      (v, p) => parseDagRunMemberId(v, p),
    ),
    coalescedWakeMemberIds: decodeArray(
      requireField(rec, 'coalescedWakeMemberIds', path),
      `${path}.coalescedWakeMemberIds`,
      (v, p) => parseDagRunMemberId(v, p),
    ),
    replayed: expectBoolean(requireField(rec, 'replayed', path), `${path}.replayed`),
  };
}

export function decodeConvergeDagRunResponse(value: unknown): ConvergeDagRunResponse {
  const path = 'dagRun.converge';
  const rec = expectRecord(value, path);
  return {
    run: decodeDagRun(requireField(rec, 'run', path), `${path}.run`),
    settled: expectBoolean(requireField(rec, 'settled', path), `${path}.settled`),
    gate: expectNullable(
      requireField(rec, 'gate', path),
      `${path}.gate`,
      decodeDagRunConvergenceGate,
    ),
  };
}

export function decodeDeleteDagRunResponse(
  value: unknown,
  expected?: { readonly workspaceId?: WorkspaceId | undefined; readonly dagRunId?: DagRunId | undefined },
): DeleteDagRunResponse {
  const path = 'orchestration.dagRun.delete';
  const rec = expectRecord(value, path);
  const workspaceId = parseWorkspaceId(
    requireField(rec, 'workspaceId', path),
    `${path}.workspaceId`,
  );
  const dagRunId = parseDagRunId(requireField(rec, 'dagRunId', path), `${path}.dagRunId`);
  const deleted = expectBoolean(requireField(rec, 'deleted', path), `${path}.deleted`);
  if (expected?.workspaceId !== undefined) {
    requireCorrelation(workspaceId, expected.workspaceId, `${path}.workspaceId`);
  }
  if (expected?.dagRunId !== undefined) {
    requireCorrelation(dagRunId, expected.dagRunId, `${path}.dagRunId`);
  }
  return { workspaceId, dagRunId, deleted };
}
