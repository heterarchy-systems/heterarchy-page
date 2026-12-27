/**
 * Canonical cross-boundary execution contract vocabulary mirroring
 * `heterarchy-contracts` (Rust Orchestration) and `heterarchy-gateway`.
 */

import { expectEnum, expectOptionalField } from './decode';

export const CanonicalRpcMethod = {
  LOCATION_LIST: 'location.list',
  WORKSPACE_SCOPE_SNAPSHOT: 'workspace.scope_snapshot',
} as const;

export const STAFFING_POLICY_KINDS = ['AUTO', 'MANUAL'] as const;
export type StaffingPolicyKind = (typeof STAFFING_POLICY_KINDS)[number];

export const ORCHESTRATION_RUN_STATES = [
  'ACTIVE',
  'CONVERGING',
  'CANDIDATE_READY',
  'REPLAN_REQUESTED',
  'HUMAN_REVIEW',
  'SETTLED',
  'ABORTED',
] as const;
export type OrchestrationRunState = (typeof ORCHESTRATION_RUN_STATES)[number];

export const ExecutionRuntimePolicy = {
  MIN_AUTONOMOUS_WRITE_QUORUM_ROSTER: 3,
} as const;

export interface OptionalDagRunExecutionContractFields {
  readonly staffingPolicy?: StaffingPolicyKind | undefined;
}

/** True for states where execution or replanning is actively progressing. */
export function isDagRunInProgressState(state: OrchestrationRunState): boolean {
  return state === 'ACTIVE' || state === 'CONVERGING' || state === 'REPLAN_REQUESTED';
}

/** True for non-terminal states that remain open (active, replanning, or awaiting human review). */
export function isDagRunOpenState(state: OrchestrationRunState): boolean {
  return isDagRunInProgressState(state) || state === 'HUMAN_REVIEW';
}

/** Copies optional canonical execution contract fields without introducing undefined keys. */
export function pickDagRunExecutionContractFields(
  source: OptionalDagRunExecutionContractFields,
): OptionalDagRunExecutionContractFields {
  return source.staffingPolicy !== undefined ? { staffingPolicy: source.staffingPolicy } : {};
}

/** Resolves whether a run is auto-staffed, preferring durable `staffingPolicy` over legacy fields. */
export function resolveDagRunIsAutoStaffed(params: {
  readonly staffingPolicy?: StaffingPolicyKind | null | undefined;
  readonly fallbackIsAuto: boolean;
}): boolean {
  if (params.staffingPolicy === 'AUTO') {
    return true;
  }
  if (params.staffingPolicy === 'MANUAL') {
    return false;
  }
  return params.fallbackIsAuto;
}

/** An absent or `null` staffing policy decodes to nothing; an unknown value fails. */
export function decodeOptionalDagRunExecutionContractFields(
  rec: Record<string, unknown>,
  path: string,
): OptionalDagRunExecutionContractFields {
  const staffingPolicy = expectOptionalField(rec, 'staffingPolicy', path, (value, fieldPath) =>
    value === null ? undefined : expectEnum(value, fieldPath, STAFFING_POLICY_KINDS),
  );
  return staffingPolicy !== undefined ? { staffingPolicy } : {};
}
