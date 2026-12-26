import { enumOf, expectBoolean, expectOptionalField, expectRecord, field, listOf, nullableField, nullableOf } from '../../../shared/decode';
import { parseDagRunEventSeq, parseDagRunId, parseDagRunMemberId, parseWorkspaceId } from '../../../shared/ids';
import { decodeConvergenceLoopSpec, decodeConvergenceRoundRecord, decodeEdgeDispatchedPromptReceipt } from '../dagConvergenceDecoders';
import { decodeDagRunAcceptanceCriteria } from '../dagRunAcceptanceCriteria';
import { decodeDagRunEscalation, decodeDagSettlementMode, decodeSettlementQualityKind, decodeSettlementQualityReason } from '../dagRunEscalationDecoders';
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
  const run = field(rec, 'run', path, decodeDagRun);
  const members = field(rec, 'members', path, listOf(decodeDagRunMember));
  const driverStatus = field(rec, 'driverStatus', path, enumOf(DAG_RUN_DRIVER_STATUSES));
  const replayed = field(rec, 'replayed', path, expectBoolean);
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
  const run = field(rec, 'run', path, decodeDagRun);
  const members = field(rec, 'members', path, listOf(decodeDagRunMember));
  const driverStatus = field(rec, 'driverStatus', path, enumOf(DAG_RUN_DRIVER_STATUSES));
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
  const convergenceLoop = expectOptionalField(rec, 'convergenceLoop', path, nullableOf(decodeConvergenceLoopSpec));
  const convergenceRounds = expectOptionalField(rec, 'convergenceRounds', path, listOf(decodeConvergenceRoundRecord));
  const promptReceipts = expectOptionalField(rec, 'promptReceipts', path, listOf(decodeEdgeDispatchedPromptReceipt));
  const settlementMode = expectOptionalField(rec, 'settlementMode', path, nullableOf(decodeDagSettlementMode));
  const settlementQuality = expectOptionalField(rec, 'settlementQuality', path, nullableOf(decodeSettlementQualityKind));
  const settlementQualityReason = expectOptionalField(rec, 'settlementQualityReason', path, nullableOf(decodeSettlementQualityReason));
  const activeEscalation = expectOptionalField(rec, 'activeEscalation', path, nullableOf(decodeDagRunEscalation));
  return {
    run: field(rec, 'run', path, decodeDagRun),
    members: field(rec, 'members', path, listOf(decodeDagRunMember)),
    verificationPanel: nullableField(rec, 'verificationPanel', path, decodeDagRunVerificationPanel),
    verdicts: field(rec, 'verdicts', path, listOf(decodeDagRunVerdict)),
    ...(driverStatus !== undefined ? { driverStatus } : {}),
    ...(terminalDisposition !== undefined ? { terminalDisposition } : {}),
    ...(terminalSummary !== undefined ? { terminalSummary } : {}),
    acceptanceCriteria: decodeDagRunAcceptanceCriteria(rec, path),
    ...(settlementMode !== undefined ? { settlementMode } : {}),
    ...(settlementQuality !== undefined ? { settlementQuality } : {}),
    ...(settlementQualityReason !== undefined ? { settlementQualityReason } : {}),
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
    events: field(rec, 'events', path, listOf(decodeDagRunEvent)),
    nextAfterSeq: nullableField(rec, 'nextAfterSeq', path, parseDagRunEventSeq),
    hasMore: field(rec, 'hasMore', path, expectBoolean),
  };
}

export function decodePostDagRunEventResponse(value: unknown): PostDagRunEventResponse {
  const path = 'dagRun.postEvent';
  const rec = expectRecord(value, path);
  return {
    event: field(rec, 'event', path, decodeDagRunEvent),
    wokenMemberIds: field(rec, 'wokenMemberIds', path, listOf(parseDagRunMemberId)),
    coalescedWakeMemberIds: field(rec, 'coalescedWakeMemberIds', path, listOf(parseDagRunMemberId)),
    replayed: field(rec, 'replayed', path, expectBoolean),
  };
}

export function decodeConvergeDagRunResponse(value: unknown): ConvergeDagRunResponse {
  const path = 'dagRun.converge';
  const rec = expectRecord(value, path);
  return {
    run: field(rec, 'run', path, decodeDagRun),
    settled: field(rec, 'settled', path, expectBoolean),
    gate: nullableField(rec, 'gate', path, decodeDagRunConvergenceGate),
  };
}

export function decodeDeleteDagRunResponse(
  value: unknown,
  expected?: { readonly workspaceId?: WorkspaceId | undefined; readonly dagRunId?: DagRunId | undefined },
): DeleteDagRunResponse {
  const path = 'orchestration.dagRun.delete';
  const rec = expectRecord(value, path);
  const workspaceId = field(rec, 'workspaceId', path, parseWorkspaceId);
  const dagRunId = field(rec, 'dagRunId', path, parseDagRunId);
  const deleted = field(rec, 'deleted', path, expectBoolean);
  if (expected?.workspaceId !== undefined) {
    requireCorrelation(workspaceId, expected.workspaceId, `${path}.workspaceId`);
  }
  if (expected?.dagRunId !== undefined) {
    requireCorrelation(dagRunId, expected.dagRunId, `${path}.dagRunId`);
  }
  return { workspaceId, dagRunId, deleted };
}
