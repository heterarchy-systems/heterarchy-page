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
import { parseDagRunEscalationId, parseDagRunMemberId } from '../../shared/ids';
import type {
  DagRunEscalation,
  DagRunEscalationReasonCode,
  DagSettlementMode,
  EscalationLifecycleStatus,
  SettlementQualityKind,
} from './dagRunDriverTypes';

const ESCALATION_REASON_CODES: readonly DagRunEscalationReasonCode[] = [
  'GATING_SEAT_FAILED',
  'EFFECTOR_INDETERMINATE',
  'VERIFIER_VETO_HARD_BOUNDARY',
  'NODE_ATTEMPT_BUDGET_EXHAUSTED',
  'REPLAN_BUDGET_EXHAUSTED',
  'DISALLOWED_DEGRADED_ACTION_RISK',
  'COORDINATOR_HOLD_UNRESOLVED',
  'COORDINATOR_ESCALATE_OWNER_DECISION',
  'MALFORMED_DECISION_RECEIPT',
  'MANUAL_PAUSE_REQUESTED',
];

const ESCALATION_LIFECYCLE_STATUSES: readonly EscalationLifecycleStatus[] = [
  'OPEN',
  'RESOLVED_RESUMED',
  'RESOLVED_ABORTED',
  'RESOLVED_SETTLED',
];

const SETTLEMENT_MODES: readonly DagSettlementMode[] = [
  'FORGE_WORKTREE_COMMIT',
  'STRUCTURED_DECISION_RECEIPT',
];

const SETTLEMENT_QUALITIES: readonly SettlementQualityKind[] = [
  'FULL',
  'DEGRADED_PARTIAL_ROSTER',
  'INDETERMINATE',
];

function decodeDagRunEscalationReasonCode(
  value: unknown,
  path: string,
): DagRunEscalationReasonCode {
  return expectEnum(value, path, ESCALATION_REASON_CODES);
}

function decodeEscalationLifecycleStatus(
  value: unknown,
  path: string,
): EscalationLifecycleStatus {
  return expectEnum(value, path, ESCALATION_LIFECYCLE_STATUSES);
}

export function decodeDagSettlementMode(value: unknown, path: string): DagSettlementMode {
  return expectEnum(value, path, SETTLEMENT_MODES);
}

export function decodeSettlementQualityKind(value: unknown, path: string): SettlementQualityKind {
  return expectEnum(value, path, SETTLEMENT_QUALITIES);
}

function decodeOptionalNullableTimestamp(
  rec: Record<string, unknown>,
  key: string,
  path: string,
): number | null {
  if (!hasOwnField(rec, key) || rec[key] === undefined || rec[key] === null) {
    return null;
  }
  return expectInteger(rec[key], `${path}.${key}`, { min: 0 });
}

function decodeOptionalNullableActor(
  rec: Record<string, unknown>,
  key: string,
  path: string,
): string | null {
  if (!hasOwnField(rec, key) || rec[key] === undefined || rec[key] === null) {
    return null;
  }
  return expectString(rec[key], `${path}.${key}`);
}

export function decodeDagRunEscalation(value: unknown, path: string): DagRunEscalation {
  const rec = expectRecord(value, path);
  if (!hasOwnField(rec, 'escalationId')) {
    throw new WireDecodeError(`${path}.escalationId`, 'missing required field');
  }
  if (!hasOwnField(rec, 'reasonCode')) {
    throw new WireDecodeError(`${path}.reasonCode`, 'missing required field');
  }
  if (!hasOwnField(rec, 'lifecycleStatus')) {
    throw new WireDecodeError(`${path}.lifecycleStatus`, 'missing required field');
  }
  if (!hasOwnField(rec, 'summary')) {
    throw new WireDecodeError(`${path}.summary`, 'missing required field');
  }
  if (!hasOwnField(rec, 'failedMemberIds')) {
    throw new WireDecodeError(`${path}.failedMemberIds`, 'missing required field');
  }
  if (!hasOwnField(rec, 'openedAtMs')) {
    throw new WireDecodeError(`${path}.openedAtMs`, 'missing required field');
  }
  const summary = expectNonEmptyString(rec.summary, `${path}.summary`);
  if (summary.trim().length === 0) {
    throw new WireDecodeError(`${path}.summary`, 'expected non-blank summary');
  }
  return {
    escalationId: parseDagRunEscalationId(rec.escalationId, `${path}.escalationId`),
    reasonCode: decodeDagRunEscalationReasonCode(rec.reasonCode, `${path}.reasonCode`),
    lifecycleStatus: decodeEscalationLifecycleStatus(rec.lifecycleStatus, `${path}.lifecycleStatus`),
    summary,
    failedMemberIds: decodeArray(rec.failedMemberIds, `${path}.failedMemberIds`, (item, itemPath) =>
      parseDagRunMemberId(item, itemPath),
    ),
    openedAtMs: expectInteger(rec.openedAtMs, `${path}.openedAtMs`, { min: 0 }),
    resolvedAtMs: decodeOptionalNullableTimestamp(rec, 'resolvedAtMs', path),
    resolvedBy: decodeOptionalNullableActor(rec, 'resolvedBy', path),
  };
}
