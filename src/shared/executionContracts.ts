/**
 * Canonical cross-boundary execution contract vocabulary mirroring
 * `heterarchy-contracts` (Rust Orchestration) and `heterarchy-gateway`.
 */

import { expectEnum, expectOptionalField } from './decode';

export const CanonicalRpcMethod = {
  LOCATION_LIST: 'location.list',
  WORKSPACE_SCOPE_SNAPSHOT: 'workspace.scope_snapshot',
  WORKSPACE_LIST_LEGACY: 'workspace.list',
  ACTIVITY_LIST: 'activity.list',
  WRITER_LEASE_GET: 'writer_lease.get',
} as const;

export type CanonicalRpcMethodValue =
  (typeof CanonicalRpcMethod)[keyof typeof CanonicalRpcMethod];

export const EXECUTION_PLAN_KINDS = ['GRAPH'] as const;
export type ExecutionPlanKind = (typeof EXECUTION_PLAN_KINDS)[number];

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
  MAX_LAUNCH_AGENTS: 12,
  MIN_AUTONOMOUS_WRITE_QUORUM_ROSTER: 3,
  LEASE_TTL_MS: 90_000,
  LEASE_HEARTBEAT_MS: 20_000,
  MAX_REPLANS_PER_RUN: 2,
  MAX_ATTEMPTS_PER_NODE: 3,
} as const;

export interface OptionalDagRunExecutionContractFields {
  readonly executionPlan?: ExecutionPlanKind | undefined;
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
  return {
    ...(source.executionPlan !== undefined ? { executionPlan: source.executionPlan } : {}),
    ...(source.staffingPolicy !== undefined ? { staffingPolicy: source.staffingPolicy } : {}),
  };
}

/** Maps canonical `ExecutionPlanKind` (`GRAPH`) to the renderer `'dag'` mode. */
export function executionPlanToUiMode(
  executionPlan: ExecutionPlanKind | null | undefined,
): 'dag' | null {
  if (executionPlan === 'GRAPH') {
    return 'dag';
  }
  return null;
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

/**
 * Resolves explicit `(executionPlan, staffingPolicy)` for Console DAG launch requests
 * so Gateway and Orchestration never infer execution intent from prompt prose.
 */
export function resolveConsoleLaunchExecutionContract(params: {
  readonly executionPlan?: ExecutionPlanKind | undefined;
  readonly staffingPolicy?: StaffingPolicyKind | undefined;
  readonly autonomousCoordinator: boolean;
}): {
  readonly executionPlan: ExecutionPlanKind;
  readonly staffingPolicy: StaffingPolicyKind;
} {
  return {
    executionPlan: params.executionPlan ?? 'GRAPH',
    staffingPolicy: params.staffingPolicy ?? (params.autonomousCoordinator ? 'AUTO' : 'MANUAL'),
  };
}

/**
 * Looks up `'dag'` mode for a `dagRunId`, preferring durable `run.executionPlan`
 * (`GRAPH` -> `'dag'`) over thread/draft metadata.
 */
export function resolveDagExecutionModeForRun(params: {
  readonly runId: string;
  readonly activeRun: {
    readonly dagRunId: string;
    readonly executionPlan?: ExecutionPlanKind | undefined;
  } | null;
  readonly runHistory: readonly {
    readonly dagRunId: string;
    readonly executionPlan?: ExecutionPlanKind | undefined;
  }[];
  readonly threads: readonly {
    readonly dagRunId: string | null;
    readonly executionMode?: 'dag' | undefined;
  }[];
  readonly drafts: readonly {
    readonly dagRunId?: string | null | undefined;
    readonly executionMode?: 'dag' | undefined;
  }[];
}): 'dag' | null {
  const matchedRun =
    (params.activeRun?.dagRunId === params.runId ? params.activeRun : undefined) ??
    params.runHistory.find((r) => r.dagRunId === params.runId);
  const fromPlan = executionPlanToUiMode(matchedRun?.executionPlan);
  if (fromPlan !== null) {
    return fromPlan;
  }
  const matchedThread = params.threads.find((t) => t.dagRunId === params.runId);
  if (matchedThread?.executionMode !== undefined) {
    return matchedThread.executionMode;
  }
  const matchedDraft = params.drafts.find((d) => d.dagRunId === params.runId);
  return matchedDraft?.executionMode ?? null;
}

/**
 * Decodes optional `executionPlan` and `staffingPolicy` wire fields on `DagRun`.
 *
 * Accepts omitted or `null` values for backward/Pydantic compatibility while failing closed
 * with `WireDecodeError` on any unrecognized non-null value.
 */
export function decodeOptionalDagRunExecutionContractFields(
  rec: Record<string, unknown>,
  path: string,
): OptionalDagRunExecutionContractFields {
  const executionPlan = expectOptionalField(rec, 'executionPlan', path, (value, fieldPath) =>
    value === null ? undefined : expectEnum(value, fieldPath, EXECUTION_PLAN_KINDS),
  );
  const staffingPolicy = expectOptionalField(rec, 'staffingPolicy', path, (value, fieldPath) =>
    value === null ? undefined : expectEnum(value, fieldPath, STAFFING_POLICY_KINDS),
  );
  return {
    ...(executionPlan !== undefined ? { executionPlan } : {}),
    ...(staffingPolicy !== undefined ? { staffingPolicy } : {}),
  };
}
