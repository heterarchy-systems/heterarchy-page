import type { ExecutionPlanKind, StaffingPolicyKind } from '../../shared/executionContracts';
import type {
  LocationId,
  LocationRevision,
  RequestId,
  ScopeRevision,
  WorkspaceId,
  WorkspaceRevision,
} from '../../shared/ids';
import type {
  CliEngine,
  ComposerApprovalMode,
  ComposerSlotRole,
  ConsoleChatApprovalMode,
  DagRun,
  DagRunExecutionPermissions,
  DagRunWorkspaceQueryScope,
  ForgeWorkspaceScope,
} from './types/primitives';
import type { DagRunMember } from './types/dagRunEntities';

export type WorkspaceQueryScope = DagRunWorkspaceQueryScope;

export type DagRunDriverStatus = 'RUNNING' | 'PAUSED' | 'IDLE';

export type DagRunTerminalDisposition =
  | 'DELIVERED'
  | 'NEEDS_USER_DECISION'
  | 'HOLD_UNRESOLVED';

export type DagRunEscalationReasonCode =
  | 'GATING_SEAT_FAILED'
  | 'EFFECTOR_INDETERMINATE'
  | 'VERIFIER_VETO_HARD_BOUNDARY'
  | 'NODE_ATTEMPT_BUDGET_EXHAUSTED'
  | 'REPLAN_BUDGET_EXHAUSTED'
  | 'DISALLOWED_DEGRADED_ACTION_RISK'
  | 'COORDINATOR_HOLD_UNRESOLVED'
  | 'COORDINATOR_ESCALATE_OWNER_DECISION'
  | 'MALFORMED_DECISION_RECEIPT'
  | 'MANUAL_PAUSE_REQUESTED'
  | 'PROVIDER_UNAVAILABLE';

export type EscalationLifecycleStatus =
  | 'OPEN'
  | 'RESOLVED_RESUMED'
  | 'RESOLVED_ABORTED'
  | 'RESOLVED_SETTLED';

export type DagSettlementMode = 'FORGE_WORKTREE_COMMIT' | 'STRUCTURED_DECISION_RECEIPT';

export type SettlementQualityKind = 'FULL' | 'DEGRADED_PARTIAL_ROSTER' | 'INDETERMINATE';

export interface DagRunEscalation {
  readonly escalationId: string;
  readonly reasonCode: DagRunEscalationReasonCode;
  readonly lifecycleStatus: EscalationLifecycleStatus;
  readonly summary: string;
  readonly failedMemberIds: readonly string[];
  readonly openedAtMs: number;
  readonly resolvedAtMs: number | null;
  readonly resolvedBy: string | null;
}

/** Launch-side acceptance criterion: a checkable condition the Verifier must observe as met. */
export interface DagRunAcceptanceCriterionInput {
  readonly id: string;
  readonly text: string;
}

/**
 * Validated acceptance settings for one DAG run launch. `captureBaseline` asks the Verifier to
 * record pre-existing failures before work starts; it is only meaningful with at least one criterion.
 */
export interface DagRunLaunchAcceptance {
  readonly criteria: readonly DagRunAcceptanceCriterionInput[];
  readonly captureBaseline: boolean;
}

/** `UNOBSERVED` means the Verifier did not check the criterion; it is not a pass. */
export type DagRunAcceptanceCriterionStatus = 'PENDING' | 'MET' | 'UNMET' | 'UNOBSERVED';

export interface DagRunAcceptanceCriterion {
  readonly id: string;
  readonly text: string;
  readonly status: DagRunAcceptanceCriterionStatus;
  readonly evidence: string | null;
}

export interface LaunchDagRunResponse {
  readonly run: DagRun;
  readonly members: readonly DagRunMember[];
  readonly driverStatus: DagRunDriverStatus;
  readonly replayed: boolean;
}

export interface PauseDagRunRequest {
  readonly requestId?: RequestId | undefined;
}

export interface ResumeDagRunRequest {
  readonly requestId: RequestId;
  readonly defaultWorktreePath: string;
  readonly approvalMode?: ConsoleChatApprovalMode | undefined;
  readonly permissions?: DagRunExecutionPermissions | undefined;
  readonly excludedModels?: readonly string[] | undefined;
}

export interface DagRunDriverControlResponse {
  readonly run: DagRun;
  readonly members: readonly DagRunMember[];
  readonly driverStatus: DagRunDriverStatus;
  readonly terminalDisposition?: DagRunTerminalDisposition | null | undefined;
  readonly terminalSummary?: string | null | undefined;
}

export interface ConsoleLaunchRegisteredScopeInput {
  readonly workspaceId: WorkspaceId;
  readonly revision: ScopeRevision;
  readonly locationId: LocationId;
  readonly locationRevision: LocationRevision;
  readonly workspaceRevision: WorkspaceRevision;
  readonly locator: string;
  readonly active: boolean;
}

export interface ConsoleLaunchAgentSlotInput {
  readonly role: ComposerSlotRole;
  readonly rosterName?: string | null | undefined;
  readonly provider: CliEngine | 'auto';
  readonly modelId: string;
  readonly effect: string;
  readonly objective?: string | null | undefined;
  readonly allowSubagents: boolean;
  readonly writeFiles?: readonly string[] | null | undefined;
}

export interface ConsoleLaunchDagRunRequest {
  readonly requestId: RequestId;
  readonly prompt: string;
  readonly scope: ForgeWorkspaceScope;
  readonly count: number;
  readonly provider: CliEngine;
  readonly modelId: string;
  readonly effect: string;
  readonly registeredScope?: ConsoleLaunchRegisteredScopeInput | null | undefined;
  readonly executionPlan?: ExecutionPlanKind | null | undefined;
  readonly staffingPolicy?: StaffingPolicyKind | null | undefined;
  readonly stagedDagWaves: true;
  readonly autonomousCoordinator?: boolean | undefined;
  readonly approvalMode?: ComposerApprovalMode | ConsoleChatApprovalMode | null | undefined;
  readonly agentSlots?: readonly ConsoleLaunchAgentSlotInput[] | null | undefined;
  readonly excludedModelIds?: readonly string[] | null | undefined;
  readonly workspaceHostPath?: string | null | undefined;
  readonly startFromWaveIndex?: number | null | undefined;
  readonly priorWaveContext?: string | null | undefined;
  readonly reusedRosterNames?: readonly string[] | null | undefined;
  readonly teamId?: string | null | undefined;
  readonly organizationId?: string | null | undefined;
  readonly acceptanceCriteria?: readonly DagRunAcceptanceCriterionInput[] | undefined;
  readonly captureBaseline?: boolean | undefined;
}

export interface ConsoleLaunchDagRunResponse {
  readonly run: DagRun;
  readonly members: readonly DagRunMember[];
  readonly driverStatus: DagRunDriverStatus;
  readonly replayed: boolean;
  readonly registeredScope: WorkspaceQueryScope;
}
