import {
  check,
  enumOf,
  expectNonEmptyString,
  expectRecord,
  expectString,
  field,
  listOf,
  nonNegativeInt,
  optionalNullableField,
  type FieldDecoder,
} from '../../shared/decode';
import { parseDagRunEscalationId, parseDagRunMemberId } from '../../shared/ids';
import type {
  DagRunEscalation,
  DagRunEscalationReasonCode,
  DagSettlementMode,
  EscalationLifecycleStatus,
  SettlementQualityKind,
  SettlementQualityReason,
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
  'PROVIDER_UNAVAILABLE',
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

const SETTLEMENT_QUALITY_REASONS: readonly SettlementQualityReason[] = [
  'REVIEW_INCOMPLETE',
  'REVIEW_REJECTION_ACCEPTED_BY_CEO',
];

export const decodeDagSettlementMode: FieldDecoder<DagSettlementMode> = enumOf(SETTLEMENT_MODES);

export const decodeSettlementQualityKind: FieldDecoder<SettlementQualityKind> = enumOf(SETTLEMENT_QUALITIES);

export const decodeSettlementQualityReason: FieldDecoder<SettlementQualityReason> = enumOf(SETTLEMENT_QUALITY_REASONS);

export function decodeDagRunEscalation(value: unknown, path: string): DagRunEscalation {
  const rec = expectRecord(value, path);
  const summary = field(rec, 'summary', path, expectNonEmptyString);
  check(summary.trim().length > 0, `${path}.summary`, 'expected non-blank summary');
  return {
    escalationId: field(rec, 'escalationId', path, parseDagRunEscalationId),
    reasonCode: field(rec, 'reasonCode', path, enumOf(ESCALATION_REASON_CODES)),
    lifecycleStatus: field(rec, 'lifecycleStatus', path, enumOf(ESCALATION_LIFECYCLE_STATUSES)),
    summary,
    failedMemberIds: field(rec, 'failedMemberIds', path, listOf(parseDagRunMemberId)),
    openedAtMs: field(rec, 'openedAtMs', path, nonNegativeInt),
    resolvedAtMs: optionalNullableField(rec, 'resolvedAtMs', path, nonNegativeInt),
    resolvedBy: optionalNullableField(rec, 'resolvedBy', path, expectString),
  };
}
