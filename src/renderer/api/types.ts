/**
 * Strict domain & Gateway wire TypeScript contracts mirroring `heterarchy-gateway`.
 *
 * All IDs and sequence spaces use branded types established exclusively by decoders.
 */

import type {
  ActivityId,
  AssignmentId,
  CommitOid,
  DagRevision,
  ForgeOutboxSequence,
  GoalId,
  LocationId,
  LocationRevision,
  MigrationId,
  NodeId,
  ProfileId,
  ProfileRevision,
  RequestId,
  ScopeRevision,
  SettlementId,
  Sha256Hex,
  SnapshotId,
  SseEpoch,
  SseSequence,
  DagRunEventId,
  DagRunEventSeq,
  DagRunId,
  DagRunMemberId,
  DagRunPanelId,
  DagRunRevision,
  DagRunVerdictId,
  WorkspaceId,
  WorkspaceRevision,
} from '../../shared/ids';
import type {
  ExecutionPlanKind,
  OrchestrationRunState,
  StaffingPolicyKind,
} from '../../shared/executionContracts';
import type {
  AgentProfile,
  CliEngine,
  ExecutionPreference,
  ProfileCreationOrigin,
  ProfileLifecycleState,
  ProfileMutationKind,
  ProfileProviderFamily,
  UpdateProfileConfigRequest,
  UpdateProfileConfigResponse,
} from './profileTypes';
import type {
  CliExecutionUsageReceipt,
  ConvergenceLoopSpec,
  ConvergenceRoundRecord,
  DagBlueprintHandoff,
  EdgeDispatchedPromptReceipt,
} from './dagConvergenceTypes';

export type {
  AgentProfile,
  CliEngine,
  ExecutionPlanKind,
  ExecutionPreference,
  ProfileCreationOrigin,
  ProfileLifecycleState,
  ProfileMutationKind,
  ProfileProviderFamily,
  StaffingPolicyKind,
  UpdateProfileConfigRequest,
  UpdateProfileConfigResponse,
};

// --- Shared Scalar & Envelope Literals ---

export type LocationState = 'enabled' | 'disabled';
export type DagNodeLifecycle =
  | 'pending'
  | 'active'
  | 'blocked'
  | 'completed'
  | 'failed'
  | 'skipped'
  | 'cancelled';
export type DagNodeStatus =
  | 'pending'
  | 'ready'
  | 'active'
  | 'blocked'
  | 'completed'
  | 'failed'
  | 'skipped'
  | 'cancelled';
export type DagLineageKind = 'split' | 'replace' | 'merge';
export type SettlementJournalState = 'prepared' | 'applied' | 'recovery_required';
export type ForgePrincipalKind = 'trusted_stdio' | 'direct_token' | 'oauth_grant';

export type LaunchLedgerStatus = 'PREPARED' | 'NOT_STARTED' | 'SPAWNED' | 'EXITED' | 'UNKNOWN';
export type LaunchUnknownReason =
  | 'BOOT_RECOVERY_AFTER_SPAWN'
  | 'EXECUTION_TIMED_OUT'
  | 'OWNERSHIP_MISMATCH'
  | 'FORCED_TERMINATION';

export type DagRunState = OrchestrationRunState;
export type DagRunRoleKind = 'COORDINATOR' | 'RESEARCHER' | 'WORKER' | 'REVIEWER' | 'VERIFIER' | 'SYNTHESIZER' | 'HELPER' | 'MONITOR';
export type DagRunWorkspaceMode = 'INHERIT' | 'SHARE' | 'BRANCH';
export type DagRunMemberState =
  | 'WAITING'
  | 'WAKE_QUEUED'
  | 'WORKING'
  | 'SUSPENDED_QUOTA'
  | 'STOPPED'
  | 'KILLED';
export type DagRunEventAuthorKind = 'MEMBER' | 'SYSTEM';
export type DagRunPanelSeatKind = 'AUTHOR' | 'VERIFIER';
export type DagRunVerdictOutcome = 'ACCEPTED' | 'REJECTED' | 'NEEDS_CHANGES';
export type DagRunConvergenceTarget = 'CANDIDATE_READY' | 'SETTLED';

export type RealtimeEventKind =
  | 'agent_state_changed'
  | 'agent_profile_state_changed'
  | 'logical_session_changed'
  | 'team_changed'
  | 'membership_changed'
  | 'leadership_changed'
  | 'provisioning_state_changed'
  | 'approval_request_changed'
  | 'approval_decision_changed'
  | 'approval_policy_changed'
  | 'agent_request_state_changed'
  | 'scheduling_changed'
  | 'workspace_scope_changed'
  | 'reviewer_assignment_changed'
  | 'reviewer_verdict_recorded'
  | 'execution_snapshot_committed'
  | 'dag_run_changed'
  | 'dag_run_member_state_changed'
  | 'dag_run_event_posted'
  | 'dag_run_verdict_recorded'
  | 'settlement_projected';

export type RealtimeResyncUnitReason =
  | 'hub_closed'
  | 'server_shutdown'
  | 'access_revoked'
  | 'authority_unavailable'
  | 'observation_gap';

export type RealtimeResyncReason =
  | RealtimeResyncUnitReason
  | { readonly lag: { readonly missedEvents: number } };

export type WorkspaceSkillScope = 'workspace' | 'global' | 'plugin';

// --- Diagnostics & Health ---

export interface HealthzResponse {
  readonly status: 'alive';
  readonly requestId: string;
}

// --- Forge Contracts ---

export interface ForgeLocator {
  readonly location_id: LocationId;
  readonly expected_revision: LocationRevision;
  readonly relative_root: string;
}

export interface ForgeWorkspaceScope {
  readonly workspace_id: WorkspaceId;
  readonly workspace_revision: WorkspaceRevision;
  readonly locator: ForgeLocator;
}

export interface ForgeWriterLeaseGetRequest {
  readonly scope: ForgeWorkspaceScope;
  readonly writerLeaseId: string;
  readonly expectedRevision: number;
}

export type ForgeWriterLeaseState = 'active' | 'released';
export type ForgeWriterLeaseStatus = 'active' | 'expired_recovery_required' | 'released';
export type ForgeWriterLeaseBlockingReason = 'expired_writer_lease' | null;
export type ForgeWriterLeaseRecoveryAction = 'none' | 'writer_lease_recovery_release';
export type ForgeWriterLeaseScopeKind = 'exact_path' | 'directory_subtree';

export interface ForgeWriterLeaseScopeEntry {
  readonly kind: ForgeWriterLeaseScopeKind;
  readonly pathBase64: string;
}

export interface ForgeWriterLeaseFoundResult {
  readonly found: true;
  readonly scope: ForgeWorkspaceScope;
  readonly writer_lease_id: string;
  readonly workspace_id: WorkspaceId;
  readonly activity_id: ActivityId;
  readonly owner_activity_id: ActivityId;
  readonly agent_id: string;
  readonly session_id: string | null;
  readonly owner_session_id: string | null;
  readonly revision: number;
  readonly state: ForgeWriterLeaseState;
  readonly observed_at_ms: number;
  readonly status: ForgeWriterLeaseStatus;
  readonly blocking_reason: ForgeWriterLeaseBlockingReason;
  readonly recovery_action: ForgeWriterLeaseRecoveryAction;
  readonly acquired_at_ms: number;
  readonly updated_at_ms: number;
  readonly lease_until_ms: number;
  readonly scopes: readonly ForgeWriterLeaseScopeEntry[];
  readonly total_scope_count: number;
  readonly scope_offset: number;
  readonly next_scope_offset: number | null;
  readonly scope_page_limit: number;
}

export type ForgeWriterLeaseGetResult =
  | { readonly found: false }
  | ForgeWriterLeaseFoundResult;

export interface ForgePrincipal {
  readonly kind: ForgePrincipalKind;
  readonly token_id: string | null;
  readonly grant_id: string | null;
}

export interface ForgeSessionActor {
  readonly session_id: string;
  readonly principal: ForgePrincipal;
  readonly workspace_id: WorkspaceId;
}

export interface ForgeLocationEntry {
  readonly location_id: LocationId;
  readonly display_name: string;
  readonly revision: LocationRevision;
  readonly state: LocationState;
}

export interface ForgeWorkspaceEntry {
  readonly locator: string;
  readonly display_name: string;
  readonly workspace_id: WorkspaceId;
  readonly workspace_revision: WorkspaceRevision;
}

export type ForgeActivityState = 'open' | 'closed' | 'interrupted';
export type ForgeActivityLiveness = 'available' | 'live' | 'expired' | 'closed' | 'interrupted';

export interface ForgeActivityListPayload {
  readonly locator: string;
  readonly workspace_id: WorkspaceId;
  readonly workspace_revision: WorkspaceRevision | number;
  readonly limit?: number | undefined;
}

export interface ForgeActivityScope {
  readonly workspace_id: WorkspaceId;
  readonly workspace_revision: WorkspaceRevision;
  readonly locator: string;
}

export interface ForgeActivityProjection {
  readonly activity_id: ActivityId;
  readonly workspace_id: WorkspaceId;
  readonly state: ForgeActivityState;
  readonly liveness: ForgeActivityLiveness;
  readonly revision: number;
  readonly created_at_ms: number;
  readonly updated_at_ms: number;
  readonly lease_owner_id: string | null;
  readonly lease_until_ms: number | null;
  readonly lease_revision: number;
}

export interface ForgeActivityListResult {
  readonly scope: ForgeActivityScope;
  readonly activities: readonly ForgeActivityProjection[];
}

export type ForgeGoalStatusKind =
  | 'active'
  | 'paused'
  | 'blocked'
  | 'completed'
  | 'failed'
  | 'cancelled';
export type ForgeGoalVerificationKind =
  | 'execution_succeeded'
  | 'file_present'
  | 'change_set_sealed'
  | 'checkpoint_ready';

export interface ForgeDashboardScope {
  readonly workspaceId: WorkspaceId;
  readonly locationId: LocationId;
  readonly locationRevision: LocationRevision;
  readonly workspaceRevision: WorkspaceRevision;
  readonly locator: string;
}

export interface ForgeGoalStatus {
  readonly kind: ForgeGoalStatusKind;
  readonly reason: string | null;
}

export interface ForgeGoalVerification {
  readonly kind: ForgeGoalVerificationKind;
  readonly description: string;
}

export interface ForgeGoal {
  readonly goalId: GoalId;
  readonly workspaceId: WorkspaceId;
  readonly revision: number;
  readonly status: ForgeGoalStatus;
  readonly objective: string;
  readonly successCriteria: readonly string[];
  readonly constraints: readonly string[];
  readonly outOfScope: readonly string[];
  readonly verificationRequirements: readonly ForgeGoalVerification[];
  readonly stopConditions: readonly string[];
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface ForgeGoalListRequest {
  readonly scope: ForgeDashboardScope;
  readonly sessionId: string | null;
  readonly activityId: ActivityId;
  readonly limit: number;
}

export interface ForgeGoalListResponse {
  readonly goals: readonly ForgeGoal[];
}

export type ForgeDashboardDagSourceState = 'current' | 'unknown' | 'stale';
export type ForgeDashboardDagNodeStatus =
  | 'pending'
  | 'running'
  | 'stopped'
  | 'verified'
  | 'failed'
  | 'unknown';
export type ForgeCanonicalDagStatus = 'pending' | 'settled' | 'unknown';

export interface ForgeDashboardDagNode {
  readonly nodeId: NodeId;
  readonly title: string;
  readonly nodeRevision: number;
  readonly status: ForgeDashboardDagNodeStatus;
}

export interface ForgeDashboardDagCounts {
  readonly pending: number;
  readonly running: number;
  readonly stopped: number;
  readonly verified: number;
  readonly failed: number;
  readonly unknown: number;
}

export interface ForgeCanonicalDagSettlement {
  readonly status: ForgeCanonicalDagStatus;
}

export interface ForgeDagProgressRequest {
  readonly scope: ForgeDashboardScope;
  readonly sessionId: string | null;
  readonly activityId: ActivityId;
  readonly goalId: GoalId;
}

export interface ForgeDagProgressResponse {
  readonly workspaceId: WorkspaceId;
  readonly activityId: ActivityId;
  readonly goalId: GoalId;
  readonly goalRevision: number | null;
  readonly dagRevision: number | null;
  readonly revisionId: string | null;
  readonly sourceState: ForgeDashboardDagSourceState;
  readonly nodes: readonly ForgeDashboardDagNode[];
  readonly counts: ForgeDashboardDagCounts;
  readonly canonical: ForgeCanonicalDagSettlement;
}

export interface ForgeDagNode {
  readonly node_id: NodeId;
  readonly ordinal: number;
  readonly title: string;
  readonly objective: string;
  readonly acceptance: readonly string[];
  readonly lifecycle: DagNodeLifecycle;
  readonly lifecycle_reason: string | null;
  readonly status: DagNodeStatus;
  readonly waiting_on: readonly NodeId[];
  readonly revision: number;
  readonly evidence_count: number;
  readonly created_at_ms: number;
  readonly updated_at_ms: number;
}

export interface ForgeDagEdge {
  readonly upstream: NodeId;
  readonly downstream: NodeId;
}

export interface ForgeDagLineage {
  readonly prior_node_id: NodeId;
  readonly successor_node_id: NodeId;
  readonly kind: DagLineageKind;
}

export interface ForgeDagCurrentFoundResult {
  readonly found: true;
  readonly goal_id: GoalId;
  readonly revision_id: string;
  readonly base_goal_revision: number;
  readonly dag_revision: DagRevision;
  readonly parent_revision: DagRevision | null;
  readonly created_at_ms: number;
  readonly head_revision: DagRevision;
  readonly head_updated_at_ms: number;
  readonly node_count: number;
  readonly nodes: readonly ForgeDagNode[];
  readonly edges: readonly ForgeDagEdge[];
  readonly lineage: readonly ForgeDagLineage[];
}

export interface ForgeDagCurrentMissingResult {
  readonly found: false;
}

export type ForgeDagCurrentResult = ForgeDagCurrentFoundResult | ForgeDagCurrentMissingResult;

export interface ForgeDagSettleRequestPayload {
  readonly scope: ForgeWorkspaceScope;
  readonly activity_id: ActivityId;
  readonly actor: ForgeSessionActor;
  readonly goal_id: GoalId;
  readonly expected_goal_revision: number;
  readonly expected_dag_revision: DagRevision;
  readonly settlement_id: SettlementId;
  readonly observed_at_ms: number;
}

export interface ForgeDagSettleResult {
  readonly settlement_id: SettlementId;
  readonly goal_id: GoalId;
  readonly dag_revision: DagRevision;
  readonly state: SettlementJournalState;
  readonly settled_at_ms: number;
  readonly terminal_sink_node_ids: readonly NodeId[];
  readonly baseline_commit_oid: CommitOid;
  readonly candidate_commit_oid: CommitOid;
  readonly baseline_tree_blake3: Sha256Hex;
  readonly settled_tree_blake3: Sha256Hex;
  readonly settled_file_count: number;
  readonly upserted_paths: readonly string[];
  readonly deleted_paths: readonly string[];
}

export interface ForgeDagRunSettlementReceipt {
  readonly settlement_id: SettlementId;
  readonly dag_run_id: DagRunId;
  readonly state: SettlementJournalState;
  readonly settled_at_ms: number;
  readonly baseline_commit_oid: string;
  readonly converged_commit_oid: string;
  readonly baseline_tree_blake3: string;
  readonly settled_tree_blake3: string;
  readonly converged_diff_digest: string;
  readonly settled_file_count: number;
  readonly upserted_paths: readonly string[];
  readonly deleted_paths: readonly string[];
}

export interface ForgeDagRunSettledOutboxEntry {
  readonly sequence: ForgeOutboxSequence;
  readonly migration_id: MigrationId;
  readonly destination_id: string;
  readonly workspace_id: WorkspaceId;
  readonly fact: {
    readonly kind: 'dag_run_settled';
    readonly settlement_id: SettlementId;
    readonly workspace_id: WorkspaceId;
    readonly activity_id: ActivityId | null;
    readonly dag_run_id: DagRunId;
    readonly settled_file_count: number;
    readonly settled_tree_digest: string;
    readonly converged_diff_digest: string;
    readonly coordinator_agent_id: string;
    readonly coordinator_session_id: string | null;
    readonly settled_at_ms: number;
  };
}

export interface ForgeDagRunSettlementGetResult {
  readonly workspace_id: WorkspaceId;
  readonly dag_run_id: DagRunId;
  readonly receipt: ForgeDagRunSettlementReceipt | null;
  readonly outbox_entry: ForgeDagRunSettledOutboxEntry | null;
}

export interface ForgeErrorDetails {
  readonly code: string;
  readonly message: string;
  readonly category: string;
  readonly retryable: boolean;
  readonly recovery_action: string;
  readonly recovery_hint: string;
}

// --- Orchestration Contracts ---

export interface RegisteredWorkspaceScope {
  readonly workspaceId: WorkspaceId;
  readonly locationId: LocationId;
  readonly locationRevision: LocationRevision;
  readonly workspaceRevision: WorkspaceRevision;
  readonly locator: string;
  readonly active: boolean;
  readonly revision: ScopeRevision;
  readonly generation: number;
  readonly updatedAtMs: number;
  readonly replayed: boolean;
}

export interface RegisterWorkspaceScopeRequest {
  readonly requestId: RequestId;
  readonly expectedRevision: ScopeRevision;
  readonly scope: {
    readonly workspaceId: WorkspaceId;
    readonly locationId: LocationId;
    readonly locationRevision: LocationRevision;
    readonly workspaceRevision: WorkspaceRevision;
    readonly locator: string;
  };
}

export type ComposerSlotRole = 'COORDINATOR' | 'RESEARCHER' | 'WORKER' | 'REVIEWER' | 'VERIFIER' | 'SYNTHESIZER' | 'LEADER_CANDIDATE';

export type ComposerApprovalMode = 'ask_for_approval' | 'approve_for_me' | 'full_access';

export type ComposerSlotSelectionMode = 'auto' | 'manual';

export interface ComposerAgentSlotSpec {
  readonly slotIndex: number;
  readonly rosterName: string;
  readonly role: ComposerSlotRole;
  readonly provider: 'codex' | 'agy' | 'claude';
  readonly modelId: string;
  readonly effect: string;
  readonly selectionMode?: ComposerSlotSelectionMode | undefined;
  readonly selectionReason?: string | undefined;
  readonly writeFiles?: readonly string[] | undefined;
  readonly objective?: string | undefined;
  readonly allowSubagents?: boolean | undefined;
}

export interface DagRunWorkspaceQueryScope {
  readonly workspaceId: WorkspaceId;
  readonly locationId: LocationId;
  readonly locationRevision: LocationRevision;
  readonly workspaceRevision: WorkspaceRevision;
  readonly locator: string;
}

export interface ForgeCreateDagRunRequest {
  readonly requestId: RequestId;
  readonly title: string;
  readonly maxMembers: number;
  readonly maxSpawnDepth: number;
  readonly maxTotalTurns: number;
  readonly requiredVerifierQuorum: number;
  readonly scope: DagRunWorkspaceQueryScope;
  readonly forgeSessionId: string;
  readonly baselineMemberId: DagRunMemberId;
  readonly excludedModels?: readonly string[] | undefined;
  readonly staffingPolicy?: StaffingPolicyKind | undefined;
}

export interface DagRunPrincipalIdentity {
  readonly kind: ForgePrincipalKind;
  readonly id: string;
}

export interface ForgeCreateDagRunResponse {
  readonly run: DagRun;
  readonly principal: DagRunPrincipalIdentity;
}

export interface DagRun {
  readonly dagRunId: DagRunId;
  readonly workspaceId: WorkspaceId;
  readonly title: string;
  readonly state: DagRunState;
  readonly maxMembers: number;
  readonly maxSpawnDepth: number;
  readonly maxTotalTurns: number;
  readonly totalTurnsUsed: number;
  readonly requiredVerifierQuorum: number;
  readonly baselineCommitOid: string;
  readonly baselineTreeBlake3Hex: string;
  readonly convergedCommitOid: string | null;
  readonly convergedTreeBlake3Hex: string | null;
  readonly convergedDiffDigestHex: string | null;
  readonly settlementRequestId: RequestId | null;
  readonly revision: DagRunRevision;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
  readonly replayed: boolean;
  readonly excludedModels?: readonly string[] | undefined;
  readonly executionPlan?: ExecutionPlanKind | undefined;
  readonly staffingPolicy?: StaffingPolicyKind | undefined;
  readonly teamId?: string | null | undefined;
  readonly organizationId?: string | null | undefined;
}

export interface DagRunMember {
  readonly memberId: DagRunMemberId;
  readonly dagRunId: DagRunId;
  readonly workspaceId: WorkspaceId;
  readonly rosterName: string;
  readonly roleKind: DagRunRoleKind;
  readonly parentMemberId: DagRunMemberId | null;
  readonly spawnDepth: number;
  readonly workspaceMode: DagRunWorkspaceMode;
  readonly worktreePath: string | null;
  readonly memberState: DagRunMemberState;
  readonly identity: {
    readonly profileId: ProfileId;
    readonly participantId: string;
    readonly principal: DagRunPrincipalIdentity;
  };
  readonly executionPreference?: ExecutionPreference | null | undefined;
  readonly committedSeenSeq: DagRunEventSeq;
  readonly inflightTargetSeq: DagRunEventSeq;
  readonly queuedWakeSeq?: DagRunEventSeq | undefined;
  readonly activeSnapshotId: SnapshotId | null;
  readonly latestSnapshotId?: SnapshotId | null | undefined;
  readonly latestSnapshotAttempt?: number | null | undefined;
  readonly attemptEpoch: number;
  readonly turnsUsed: number;
  readonly lastOutputCommitOid: string | null;
  readonly lastOutputTreeBlake3Hex: string | null;
  readonly usageReceipt?: CliExecutionUsageReceipt | null | undefined;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export type DagRunRoleKindInput = 'coordinator' | 'researcher' | 'worker' | 'reviewer' | 'verifier' | 'synthesizer' | 'helper' | 'monitor';
export type DagRunWorkspaceModeInput = 'inherit' | 'share' | 'branch';

export interface AddDagRunMemberRequest {
  readonly memberId: DagRunMemberId;
  readonly rosterName: string;
  readonly roleKind: DagRunRoleKindInput;
  readonly parentMemberId: DagRunMemberId | null;
  readonly workspaceMode: DagRunWorkspaceModeInput;
  readonly worktreePath: string | null;
  readonly identity: {
    readonly profileId: ProfileId;
    readonly participantId: string;
    readonly principal: {
      readonly kind: ForgePrincipalKind;
      readonly id: string;
    };
  };
}

export interface DagRunExecutionPermissions {
  readonly allowWorkspaceWrite: boolean;
  readonly allowLocalShell: boolean;
  readonly allowNetwork: boolean;
}

export interface DagRunExecutionTimeouts {
  readonly startupTimeoutMs: number;
  readonly executionTimeoutMs: number;
  readonly terminationGraceMs: number;
}

export interface DagRunMcpGrant {
  readonly tokenId: string;
  readonly issuedAtMs: number;
  readonly expiresAtMs: number;
}

export interface DispatchDagRunTurnRequest {
  readonly snapshotRequestId: RequestId;
  readonly snapshotId: SnapshotId;
  readonly activityId: ActivityId;
  readonly defaultWorktreePath: string;
  readonly leaseId: string;
  readonly leaseRevision: number;
  readonly leaseExpiresAtMs: number;
  readonly mcpGrant: DagRunMcpGrant | null;
  readonly permissions: DagRunExecutionPermissions;
  readonly timeouts: DagRunExecutionTimeouts;
  readonly dispatchedAtMs: number | null;
  readonly cleanExitOutputCommitOid: string | null;
  readonly cleanExitOutputTreeBlake3Hex: string | null;
  readonly forgeSessionId: string | null;
  readonly allowSubagents?: boolean | undefined;
}

export interface ForgeDispatchDagRunTurnRequest {
  readonly scope: ForgeWorkspaceScope;
  readonly writerLeaseId: string;
  readonly expectedLeaseRevision: number;
  readonly expectedForgeSessionId: string;
  readonly snapshotRequestId: RequestId;
  readonly snapshotId: SnapshotId;
  readonly approvalMode?: ConsoleChatApprovalMode | undefined;
  readonly approval_mode?: ConsoleChatApprovalMode | undefined;
  readonly allowSubagents?: boolean | undefined;
}

export interface DagRunExecutionSnapshot {
  readonly snapshotId: SnapshotId;
  readonly workspaceId: WorkspaceId;
  readonly goalId: GoalId;
  readonly dagRevision: DagRevision;
  readonly nodeId: NodeId;
  readonly assignmentId: AssignmentId;
  readonly attempt: number;
  readonly activityId: ActivityId;
  readonly profileId: ProfileId;
  readonly profileRevision: ProfileRevision;
  readonly resolvedEngine: string;
  readonly resolvedModel: string;
  readonly resolvedReasoning: string | null;
  readonly rolePromptDigestHex: string | null;
  readonly worktreePath: string;
  readonly leaseId: string;
  readonly leaseRevision: number;
  readonly leaseExpiresAtMs: number;
  readonly mcpGrant: DagRunMcpGrant | null;
  readonly permissions: DagRunExecutionPermissions;
  readonly timeouts: DagRunExecutionTimeouts;
  readonly committedAtMs: number;
}

export interface DagRunProcessOwnership {
  readonly pid: number;
  readonly pgid: number;
  readonly startTime: string;
  readonly bootId: string;
}

export interface DagRunLaunchLedgerState {
  readonly status: LaunchLedgerStatus;
  readonly ownership: DagRunProcessOwnership | null;
  readonly exitCode: number | null;
  readonly unknownReason: LaunchUnknownReason | null;
  readonly observedAtMs: number | null;
}

export interface DagRunLaunchLedgerRecord {
  readonly snapshotId: SnapshotId;
  readonly workspaceId: WorkspaceId;
  readonly goalId: GoalId;
  readonly dagRevision: DagRevision;
  readonly nodeId: NodeId;
  readonly assignmentId: AssignmentId;
  readonly attempt: number;
  readonly state: DagRunLaunchLedgerState;
  readonly revision: number;
  readonly updatedAtMs: number;
}

export interface DagRunClaimedTurnBatch {
  readonly dagRunId: DagRunId;
  readonly member: DagRunMember;
  readonly snapshotId: SnapshotId;
  readonly committedSeenSeq: DagRunEventSeq;
  readonly inflightTargetSeq: DagRunEventSeq;
  readonly events: readonly DagRunEvent[];
  readonly totalBodyBytes: number;
}

export interface DagRunDispatchSupervision {
  readonly status: string;
  readonly ledger: DagRunLaunchLedgerRecord;
  readonly exitCode: number | null;
  readonly termination: string | null;
  readonly unknownReason: LaunchUnknownReason | null;
}

export interface DagRunDispatchDisposition {
  readonly kind: string;
  readonly member: DagRunMember;
  readonly exitCode: number | null;
  readonly timedOut: boolean;
}

export interface DagRunDispatchTurnResponse {
  readonly claimedBatch: DagRunClaimedTurnBatch;
  readonly committedSnapshot: DagRunExecutionSnapshot;
  readonly supervision: DagRunDispatchSupervision;
  readonly disposition: DagRunDispatchDisposition;
  readonly usedParentSpawnerSlot: boolean;
}

export interface DagRunEvent {
  readonly eventId: DagRunEventId;
  readonly workspaceId: WorkspaceId;
  readonly dagRunId: DagRunId;
  readonly seq: DagRunEventSeq;
  readonly authorKind: DagRunEventAuthorKind;
  readonly authorMemberId: DagRunMemberId | null;
  readonly authorName: string;
  readonly authorEpoch: number | null;
  readonly body: string;
  readonly createdAtMs: number;
}

export interface DagRunVerificationPanel {
  readonly panelId: DagRunPanelId;
  readonly dagRunId: DagRunId;
  readonly workspaceId: WorkspaceId;
  readonly requiredQuorum: number;
  readonly autoCreated: boolean;
  readonly seats: readonly {
    readonly memberId: DagRunMemberId;
    readonly seatKind: DagRunPanelSeatKind;
    readonly assignedAtMs: number;
  }[];
  readonly createdAtMs: number;
  readonly replayed: boolean;
}

export interface DagRunVerdict {
  readonly verdictId: DagRunVerdictId;
  readonly requestId: RequestId;
  readonly panelId: DagRunPanelId;
  readonly dagRunId: DagRunId;
  readonly verifierMemberId: DagRunMemberId;
  readonly outcome: DagRunVerdictOutcome;
  readonly reviewedDiffDigestHex: string;
  readonly rationale: string;
  readonly recordedAtMs: number;
  readonly replayed: boolean;
}

export interface DagRunConvergenceGate {
  readonly panelId: DagRunPanelId;
  readonly dagRunId: DagRunId;
  readonly convergedDiffDigestHex: string;
  readonly requiredQuorum: number;
  readonly acceptedVerdicts: readonly DagRunVerdict[];
}

export type * from './dagRunDriverTypes';
import type {
  DagRunAcceptanceCriterion,
  DagRunDriverStatus,
  DagRunEscalation,
  DagRunTerminalDisposition,
  DagSettlementMode,
  SettlementQualityKind,
} from './dagRunDriverTypes';

export interface DagRunInspection {
  readonly run: DagRun;
  readonly members: readonly DagRunMember[];
  readonly verificationPanel: DagRunVerificationPanel | null;
  readonly verdicts: readonly DagRunVerdict[];
  readonly driverStatus?: DagRunDriverStatus | undefined;
  readonly terminalDisposition?: DagRunTerminalDisposition | null | undefined;
  readonly terminalSummary?: string | null | undefined;
  readonly acceptanceCriteria: readonly DagRunAcceptanceCriterion[];
  readonly settlementMode?: DagSettlementMode | null | undefined;
  readonly settlementQuality?: SettlementQualityKind | null | undefined;
  readonly activeEscalation?: DagRunEscalation | null | undefined;
  readonly convergenceLoop?: ConvergenceLoopSpec | null | undefined;
  readonly convergenceRounds?: readonly ConvergenceRoundRecord[] | undefined;
  readonly promptReceipts?: readonly EdgeDispatchedPromptReceipt[] | undefined;
}

export interface DagRunEventsPage {
  readonly events: readonly DagRunEvent[];
  readonly nextAfterSeq: DagRunEventSeq | null;
  readonly hasMore: boolean;
}

export interface PostDagRunEventRequest {
  readonly eventId: DagRunEventId;
  readonly authorMemberId?: DagRunMemberId | null | undefined;
  readonly body: string;
}

export interface PostDagRunEventResponse {
  readonly event: DagRunEvent;
  readonly wokenMemberIds: readonly DagRunMemberId[];
  readonly coalescedWakeMemberIds: readonly DagRunMemberId[];
  readonly replayed: boolean;
}

export interface SwitchDagRunMemberModelRequest {
  readonly newProfileId: ProfileId | null;
  readonly requestId: RequestId | null;
  readonly profileId: ProfileId | null;
  readonly expectedProfileRevision: ProfileRevision | null;
  readonly newPreference: ExecutionPreference | null;
}

export interface DagRunModelSwitchResponse {
  readonly member: DagRunMember;
  readonly profileId: ProfileId;
  readonly profileRevision: ProfileRevision;
  readonly resolvedPreference: ExecutionPreference;
}

export interface ConvergeDagRunResponse {
  readonly run: DagRun;
  readonly settled: boolean;
  readonly gate: DagRunConvergenceGate | null;
}

// --- Mixed Composition Contracts ---

export interface MixedDagRunOverviewResponse {
  readonly workspaceId: WorkspaceId;
  readonly dagRunId: DagRunId;
  readonly forgeSettlement: ForgeDagRunSettlementGetResult;
  readonly orchestration: DagRunInspection;
}

// --- Realtime SSE Contracts ---

export interface OrchestrationRealtimeEvent {
  readonly epoch: SseEpoch;
  readonly sequence: SseSequence;
  readonly kind: RealtimeEventKind;
  readonly resourceId: string;
  readonly resourceRevision: number;
  readonly workspaceId: WorkspaceId | null;
  readonly occurredAtMs: number;
}

export interface OrchestrationResyncNotice {
  readonly reason: RealtimeResyncReason;
  readonly currentEpoch: SseEpoch;
  readonly lastDeliveredSequence: SseSequence;
}

export type OrchestrationSseMessage =
  | {
      readonly type: 'state_changed';
      readonly id: string;
      readonly event: OrchestrationRealtimeEvent;
    }
  | {
      readonly type: 'resync_required';
      readonly retryMs: number | null;
      readonly notice: OrchestrationResyncNotice;
    };

// --- Phase 2 Auxiliary BFF Endpoints (#89 + #96) ---

export interface ExecutionSnapshotFilterParams {
  readonly goalId: GoalId;
  readonly dagRevision: DagRevision;
  readonly nodeId: NodeId;
  readonly assignmentId: AssignmentId;
  readonly attempt: number;
  readonly fromOffset?: number;
}

export interface SnapshotPrefixFrame {
  readonly snapshotId: SnapshotId;
  readonly workspaceId: WorkspaceId;
  readonly offset: number;
  readonly text: string;
  readonly status: LaunchLedgerStatus;
}

export interface SnapshotDeltaFrame {
  readonly snapshotId: SnapshotId;
  readonly offset: number;
  readonly chunk: string;
}

export interface SnapshotCompletedFrame {
  readonly snapshotId: SnapshotId;
  readonly totalBytes: number;
  readonly status: LaunchLedgerStatus;
  readonly exitCode: number | null;
}

export type OutputStreamFrame =
  | { readonly type: 'snapshot_prefix'; readonly payload: SnapshotPrefixFrame }
  | { readonly type: 'delta'; readonly payload: SnapshotDeltaFrame }
  | { readonly type: 'completed'; readonly payload: SnapshotCompletedFrame };

export interface WorkspaceSkillMetadata {
  readonly name: string;
  readonly description: string;
  readonly scope: WorkspaceSkillScope;
  readonly relativeId: string;
  /** Alias matching `relativeId` for UI view-model callers. */
  readonly identifier: string;
}

export interface WorkspaceSkillsResponse {
  readonly workspaceId: WorkspaceId | null;
  readonly skills: readonly WorkspaceSkillMetadata[];
  readonly truncated: boolean;
}

export interface DaemonLogFileSnapshot {
  readonly service: string;
  readonly logPath: string;
  readonly available: boolean;
  readonly sizeBytes: number;
  readonly lines: readonly string[];
}

export interface DaemonTraceEvent {
  readonly name: string;
  readonly startMs: number;
  readonly durationMs: number;
  readonly status: string;
  readonly httpStatus: number | null;
  readonly error: string | null;
}

export interface DaemonTraceSnapshot {
  readonly traceId: string;
  readonly elapsedMs: number;
  readonly bffHttpStatus: number;
  readonly events: readonly DaemonTraceEvent[];
}

export interface DaemonLogsResponse {
  readonly logDirectory: string;
  readonly services: readonly DaemonLogFileSnapshot[];
  readonly recentTraces: readonly DaemonTraceSnapshot[];
}

export interface McpConnectionItem {
  readonly id: string;
  readonly name: string;
  readonly client: 'codex' | 'antigravity';
  readonly transport: string;
  readonly endpoint: string;
  readonly enabled: boolean;
  readonly sourcePath: string;
  readonly description: string;
}

export interface McpCatalogTemplate {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly transport: string;
  readonly endpoint: string;
  readonly authKind: string;
  readonly connectedCodex: boolean;
  readonly connectedAntigravity: boolean;
}

export interface McpConnectionsResponse {
  readonly codexConfigPath: string;
  readonly antigravityConfigPath: string;
  readonly codexServers: readonly McpConnectionItem[];
  readonly antigravityServers: readonly McpConnectionItem[];
  readonly catalog: readonly McpCatalogTemplate[];
}

export interface UpsertMcpConnectionRequest {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly transport: 'url' | 'tunnel' | 'stdio';
  readonly endpoint: string;
  readonly authKind: 'OAuth' | 'Bearer' | 'None';
  readonly target: 'both' | 'codex' | 'antigravity';
}

export interface ClientSkillItem {
  readonly id: string;
  readonly name: string;
  readonly client: 'codex' | 'antigravity';
  readonly description: string;
  readonly sourcePath: string;
}

export interface SkillPackageItem {
  readonly packageId: string;
  readonly displayName: string;
  readonly description: string;
  readonly skillIds: readonly string[];
  readonly updatedAtMs: number;
}

export interface SkillPackagesResponse {
  readonly packages: readonly SkillPackageItem[];
  readonly storageDbPath?: string | undefined;
  readonly codexSkillsPath?: string | undefined;
  readonly antigravitySkillsPath?: string | undefined;
  readonly codexSkills?: readonly ClientSkillItem[] | undefined;
  readonly antigravitySkills?: readonly ClientSkillItem[] | undefined;
}

export interface UpsertSkillPackageRequest {
  readonly packageId: string;
  readonly displayName: string;
  readonly description: string;
  readonly skillIds: readonly string[];
}

export type {
  CreateScheduleRequest,
  DiscussionScheduleHandoffResponse,
  ScheduleApprovalDecision,
  ScheduleApprovalState,
  ScheduleCreatorKind,
  ScheduleDiscussionHandoffRequest,
  ScheduleLivenessProjection,
  ScheduleOccurrenceResolution,
  ScheduleOnParkedPolicy,
  ScheduledAction,
  ScheduledComposerAgentSlotSpec,
  ScheduledExecutionKind,
  ScheduledJobItem,
  ScheduledOccurrence,
  ScheduledOccurrenceStatus,
  ScheduledPendingRun,
  ScheduledPendingRunsResponse,
  ScheduledDagConfig,
  ScheduledTrigger,
  SchedulesResponse,
  UpdateScheduleRequest,
} from './scheduledTypes';

// --- Console Chat (`/diagnostics/console/chat`) ---

export type ConsoleChatExecutionStatus = 'completed' | 'unavailable' | 'failed' | 'unknown';
export type ConsoleChatErrorCode =
  | 'cli_not_found'
  | 'cli_auth_required'
  | 'cli_route_unavailable'
  | 'cli_timeout'
  | 'cli_failed'
  | 'cli_output_missing'
  | 'cli_output_limit'
  | 'cli_busy';

export type ConsoleChatActionKind =
  | 'search'
  | 'files'
  | 'thinking'
  | 'writing'
  | 'tool'
  | 'lifecycle';

export interface ConsoleChatEvent {
  readonly sequence: number;
  readonly eventType: string;
  readonly itemType: string | null;
  readonly status: string | null;
}

export interface ConsoleChatStreamStartedEvent {
  readonly threadId: string;
  readonly provider: string;
  readonly modelId: string;
  readonly effect: string;
  readonly workspaceBound: boolean;
  readonly webSearchEnabled: boolean;
}

export interface ConsoleChatLiveEvent {
  readonly sequence: number;
  readonly eventType: string;
  readonly itemType: string | null;
  readonly status: string | null;
  readonly actionKind: ConsoleChatActionKind;
  readonly actionLabel: string;
  readonly detail: string | null;
  readonly reasoningSummary: string | null;
  readonly textPreview: string | null;
}

export type ConsoleChatStreamFrame =
  | { readonly kind: 'started'; readonly started: ConsoleChatStreamStartedEvent }
  | { readonly kind: 'cli_event'; readonly event: ConsoleChatLiveEvent }
  | { readonly kind: 'final'; readonly response: ConsoleChatResponse };

export type ConsoleChatApprovalMode = 'read-only' | 'workspace-write' | 'full-access';

export type AllowedImageMediaType = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';

export interface ConsoleMediaUploadItemRequest {
  readonly name: string;
  readonly mediaType: AllowedImageMediaType;
  readonly dataBase64: string;
}

export interface ConsoleMediaUploadedItem {
  readonly mediaId: string;
  readonly name: string;
  readonly mediaType: AllowedImageMediaType;
  readonly byteLength: number;
  readonly stagedPath: string;
  readonly url: string;
}

export interface ConsoleMediaUploadResponse {
  readonly items: readonly ConsoleMediaUploadedItem[];
}

export interface ConsoleChatRequest {
  readonly threadId: string;
  readonly workspaceId: string | null;
  readonly workspaceName: string;
  readonly workspacePath?: string | null | undefined;
  readonly message: string;
  readonly modelId: string;
  readonly provider: string;
  readonly effect: string;
  readonly fastMode: boolean;
  readonly enableWebSearch?: boolean | undefined;
  readonly attachedSkills: readonly string[];
  readonly imagePaths?: readonly string[] | undefined;
  readonly approval_mode?: ConsoleChatApprovalMode | undefined;
  readonly approvalMode?: ConsoleChatApprovalMode | undefined;
}

export interface ConsoleChatMessage {
  readonly messageId: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly modelId: string;
  readonly effect: string;
  readonly fastMode: boolean;
  readonly attachedSkills: readonly string[];
  readonly createdAtMs: number;
}

export interface ConsoleChatResponse {
  readonly threadId: string;
  readonly turnId: string;
  readonly reply: string;
  readonly modelId: string;
  readonly provider: string;
  readonly effect: string;
  readonly fastMode: boolean;
  readonly latencyMs: number;
  readonly createdAtMs: number;
  /** Missing from older Gateway responses; decoded as `unknown`, never success. */
  readonly executionStatus: ConsoleChatExecutionStatus;
  readonly reasoningSummary: string | null;
  readonly events: readonly ConsoleChatEvent[];
  readonly errorCode: ConsoleChatErrorCode | null;
  readonly messages: readonly ConsoleChatMessage[];
}

export interface ConsoleChatDeleteResponse {
  readonly threadId: string;
  readonly deletedMessages: number;
}

export type ConsoleItemMetaKind = 'thread' | 'dag' | 'workspace';

export interface ConsoleItemMeta {
  readonly itemKind: ConsoleItemMetaKind;
  readonly itemId: string;
  readonly workspaceId: string | null;
  readonly customTitle: string | null;
  readonly isFavorite: boolean;
  readonly isDeleted: boolean;
  readonly updatedAtMs: number;
  readonly parent_item_id?: string | null | undefined;
  readonly execution_mode?: string | null | undefined;
}

export interface ConsoleItemMetaListResponse {
  readonly items: readonly ConsoleItemMeta[];
}

export interface UpsertConsoleItemMetaRequest {
  readonly itemKind: ConsoleItemMetaKind;
  readonly itemId: string;
  readonly workspaceId?: string | null | undefined;
  readonly customTitle?: string | null | undefined;
  readonly isFavorite?: boolean | undefined;
  readonly isDeleted?: boolean | undefined;
  readonly parent_item_id?: string | null | undefined;
  readonly execution_mode?: string | null | undefined;
}

export interface ConsoleProjectItem {
  readonly projectId: WorkspaceId;
  /** Orchestration workspace id (`adopted ?? project_id`): every orchestration-scoped call uses it. */
  readonly workspaceId: WorkspaceId;
  readonly displayName: string;
  readonly hostPath: string;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface ConsoleProjectsResponse {
  readonly projects: readonly ConsoleProjectItem[];
}

export interface UpsertConsoleProjectRequest {
  readonly projectId?: string | undefined;
  readonly displayName: string;
  readonly hostPath: string;
}

export interface BatchDeleteConsoleProjectsResponse {
  readonly projects: readonly ConsoleProjectItem[];
  readonly hiddenWorkspaceIds: readonly string[];
}

export interface EnsureConsoleProjectScopeResponse {
  readonly projectId: string;
  readonly workspaceId: WorkspaceId;
  readonly displayName: string;
  readonly hostPath: string;
  readonly locationId: LocationId;
  readonly locationRevision: LocationRevision;
  readonly workspaceRevision: WorkspaceRevision;
  readonly locator: string;
  readonly scopeRevision: ScopeRevision;
  readonly generation: number;
  readonly active: boolean;
}

// --- Agent Profile mutations ---

export interface CreateProfileRequest {
  readonly stableName: string;
  readonly displayName: string;
  readonly preferredModel: string | null;
  readonly preferredReasoning: string | null;
  readonly baseCapabilities: readonly string[];
  readonly executionPreference?: ExecutionPreference | null;
  readonly personaSkillId?: string | null | undefined;
}

export interface CreateProfileResponse {
  readonly profile: AgentProfile;
  readonly created: boolean;
}

export interface RetireProfileResponse {
  readonly profile: AgentProfile;
}

// --- Heterarchy Broker settings + OAuth/MCP status ---

export type BrokerMode = 'single' | 'cluster';

export interface BrokerClusterNodeSpec {
  readonly nodeId: string;
  readonly brokerAddress: string;
  readonly operationsAddress: string;
}

export interface BrokerSettingsRequest {
  readonly mode: BrokerMode;
  readonly brokerAddress: string;
  readonly operationsAddress: string;
  readonly clusterNodes: readonly BrokerClusterNodeSpec[];
  readonly tlsEnabled: boolean;
  readonly quorumSize: number;
  readonly fencingEpoch: number;
}

export interface BrokerNodeStatus {
  readonly nodeId: string;
  readonly brokerAddress: string;
  readonly operationsAddress: string;
  readonly brokerReachable: boolean;
  readonly operationsReachable: boolean;
  readonly healthOk: boolean;
}

export interface BrokerSettingsResponse {
  readonly mode: BrokerMode;
  readonly brokerAddress: string;
  readonly operationsAddress: string;
  readonly tlsEnabled: boolean;
  readonly quorumSize: number;
  readonly fencingEpoch: number;
  readonly healthy: boolean;
  readonly probedAtMs: number;
  readonly nodes: readonly BrokerNodeStatus[];
  readonly updatedAtMs: number;
  readonly lastProbeDetail: string;
}

export type CliToolKey = 'codex' | 'agy' | 'claude';

export type CliPathSource =
  | 'configured'
  | 'path'
  | 'login_shell'
  | 'known_dir'
  | 'configured_invalid'
  | 'not_found';

export type CliLoginState = 'logged_in' | 'logged_out' | 'unknown';

export interface CliToolStatus {
  readonly tool: CliToolKey;
  readonly displayName: string;
  readonly enabled: boolean;
  readonly configuredPath: string | null;
  readonly effectivePath: string | null;
  readonly source: CliPathSource;
  readonly detectedCandidates: readonly string[];
  readonly executableValid: boolean;
  readonly version: string | null;
  readonly loginState: CliLoginState;
  readonly loginDetail: string;
  readonly jsonStreamMode: string;
  readonly notes: readonly string[];
}

export interface CliSettingsResponse {
  readonly tools: readonly CliToolStatus[];
  readonly detectedAtMs: number;
}

export interface CodexQuotaWindow {
  readonly usedPercent: number;
  readonly durationMinutes: number | null;
  readonly resetsAtSec: number | null;
}

export type CliQuotaState = 'available' | 'unavailable' | 'not_configured';
export type CliQuotaIssue = 'unreported' | 'limited' | 'error' | 'invalid';
export type CliErrorCode =
  | 'CLI_BUSY'
  | 'CLI_NOT_FOUND'
  | 'CLI_AUTH_REQUIRED'
  | 'CLI_ROUTE_UNAVAILABLE'
  | 'CLI_RATE_LIMITED'
  | 'CLI_QUOTA_EXHAUSTED'
  | 'CLI_TIMEOUT'
  | 'CLI_OUTPUT_LIMIT'
  | 'CLI_OUTPUT_MISSING'
  | 'CLI_CANCELLED'
  | 'CLI_INVALID_WORKSPACE'
  | 'CLI_FAILED';

export interface CliRateLimitDetail {
  readonly retryAfterSec: number | null;
  readonly resetsAtSec: number | null;
  readonly windowKind: string | null;
}

export interface AntigravityQuotaWindow {
  readonly group: 'gemini' | 'claude_gpt_oss';
  readonly durationMinutes: number;
  readonly remainingFraction: number | null;
  readonly resetsAtSec: number | null;
}

export interface AntigravityQuotas {
  readonly state: CliQuotaState;
  readonly windows: readonly AntigravityQuotaWindow[];
  readonly observedAtMs?: number | null | undefined;
  readonly rateLimit?: CliRateLimitDetail | null | undefined;
  readonly errorCode?: CliErrorCode | null | undefined;
  readonly issue?: CliQuotaIssue | null | undefined;
}

export type ClaudeQuotaBucket = 'all_models' | 'fable' | 'sonnet' | 'opus';

export interface ClaudeQuotaWindow {
  readonly bucket: ClaudeQuotaBucket;
  readonly durationMinutes: number;
  readonly usedPercent: number;
  readonly resetsAtSec: number | null;
}

export interface ClaudeQuotas {
  readonly state: CliQuotaState;
  readonly windows: readonly ClaudeQuotaWindow[];
  readonly observedAtMs?: number | null | undefined;
  readonly rateLimit?: CliRateLimitDetail | null | undefined;
  readonly errorCode?: CliErrorCode | null | undefined;
  readonly issue?: CliQuotaIssue | null | undefined;
}

export interface CliQuotasResponse {
  readonly codexState: CliQuotaState;
  readonly primary: CodexQuotaWindow | null;
  readonly secondary: CodexQuotaWindow | null;
  readonly codexObservedAtMs?: number | null | undefined;
  readonly codexAccountObservedAtMs?: number | null | undefined;
  readonly codexRateLimit?: CliRateLimitDetail | null | undefined;
  readonly codexErrorCode?: CliErrorCode | null | undefined;
  readonly codexIssue?: CliQuotaIssue | null | undefined;
  readonly antigravity: AntigravityQuotas | null;
  readonly claude: ClaudeQuotas | null;
  readonly observedAtMs: number | null;
}

export interface OAuthMcpStatusResponse {
  readonly protectedResourceUrl: string;
  readonly authorizationServerUrl: string;
  readonly mcpEndpointUrl: string;
  readonly oauthEnabled: boolean;
  readonly registeredClientsCount: number;
  readonly activeTokensCount: number;
  readonly supportedScopes: readonly string[];
  readonly mcpTools: readonly string[];
}

export type {
  ConsoleRuntimeSettingsResponse,
  UpdateConsoleRuntimeSettingsRequest,
} from './runtimeSettingsHelpers';

export type DiscussionSessionStatus = 'running' | 'completed' | 'partial' | 'unavailable';
export type DiscussionStepStatus = 'pending' | 'running' | 'completed' | 'stopped' | 'failed';
import type { DiscussionAppliedPersona, DiscussionAppliedPersonas, DiscussionContextPreset, DiscussionCoreParticipantRole, DiscussionDebaterRole, DiscussionExtraDebaterRole, DiscussionHarnessRole, DiscussionModelsSpec, DiscussionRequestedPersonas, DiscussionRole, DiscussionRound1Mode, DiscussionSeatAssistantSpec, DiscussionSeatProvider, DiscussionSeatSpec, DiscussionSystemHarness } from './discussionAssistantTypes';
import type { DiscussionCompactionItem, DiscussionHarnessContextBudgets, DiscussionInterventionKind, DiscussionInterventionLifecycle, DiscussionMultipartySessionFields, DiscussionParticipantSpecInput, DiscussionPauseResolutionAction, DiscussionReferenceScopeInput, ParticipantModelSwapInput } from './discussionMultipartyTypes';
export type { DiscussionAppliedPersona, DiscussionAppliedPersonas, DiscussionContextPreset, DiscussionCoreParticipantRole, DiscussionDebaterRole, DiscussionExtraDebaterRole, DiscussionHarnessRole, DiscussionModelsSpec, DiscussionRequestedPersonas, DiscussionRole, DiscussionRound1Mode, DiscussionSeatAssistantSpec, DiscussionSeatProvider, DiscussionSeatSpec, DiscussionSystemHarness };
export type * from './discussionMultipartyTypes';
export type DiscussionHandoffRecommendedMode = 'dag';
export type DiscussionCitationKind = 'file' | 'url';

export interface DiscussionAdrReceipt {
  readonly noteId: string;
  readonly path: string;
  readonly contentHash: string;
  readonly wikilink: string;
  readonly savedAtMs: number;
}

export interface DiscussionHarnessPresetSummary {
  readonly id: string;
  readonly displayName: string;
  readonly description: string;
  readonly defaultMaxRounds: number;
}

export interface DiscussionConvergenceGateHarness {
  readonly concludedTag: string;
  readonly continueTag: string;
  readonly gateInstructionTemplate: string;
  readonly finalSynthesisInstruction: string;
}

export interface DiscussionInjectedSteeringStep {
  readonly role: DiscussionHarnessRole;
  readonly shortLabel: string;
  readonly title: string;
  readonly instruction: string;
}

export interface DiscussionInitialStepTemplate {
  readonly stepIndex: number;
  readonly round: number;
  readonly role: DiscussionHarnessRole;
  readonly opening: boolean;
  readonly blindParallel?: boolean | undefined;
  readonly convergenceGate: boolean;
  readonly shortLabel: string;
  readonly title: string;
  readonly instruction: string;
}

export interface DiscussionAdaptiveStepTemplate {
  readonly role: DiscussionHarnessRole;
  readonly convergenceGate: boolean;
  readonly shortLabel: string;
  readonly title: string;
  readonly finalShortLabel: string | null;
  readonly finalTitle: string | null;
  readonly instruction: string;
}

export interface DiscussionFollowupStepTemplate {
  readonly role: DiscussionHarnessRole;
  readonly convergenceGate: boolean;
  readonly shortLabel: string;
  readonly title: string;
  readonly instruction: string;
}

export interface DiscussionHarnessTemplate {
  readonly schemaVersion: number;
  readonly harnessId: string;
  readonly version: string;
  readonly activePresetId: string;
  readonly presets: readonly DiscussionHarnessPresetSummary[];
  readonly defaultMaxRounds: number;
  readonly system: DiscussionSystemHarness;
  readonly convergenceGate: DiscussionConvergenceGateHarness;
  readonly initialSteps: readonly DiscussionInitialStepTemplate[];
  readonly adaptiveRoundSteps: readonly DiscussionAdaptiveStepTemplate[];
  readonly humanFollowupSteps: readonly DiscussionFollowupStepTemplate[];
  readonly injectedSteeringStep: DiscussionInjectedSteeringStep;
  readonly contextBudgets?: DiscussionHarnessContextBudgets | null | undefined;
}

export interface CreateDiscussionSessionRequest {
  readonly requestId: string | null;
  readonly goal: string;
  readonly presetId: string | null;
  readonly maxRounds: number | null;
  readonly models: DiscussionModelsSpec;
  readonly round1Mode?: DiscussionRound1Mode | null | undefined;
  readonly participants?: readonly DiscussionParticipantSpecInput[] | null | undefined;
  readonly moderatorSystemPromptId?: string | null | undefined;
  readonly referenceScope?: DiscussionReferenceScopeInput | null | undefined;
  readonly totalCallBudget?: number | null | undefined;
  readonly maxConcurrency?: number | null | undefined;
  readonly personas?: DiscussionRequestedPersonas | null | undefined;
  readonly enableWebSearch: boolean;
  readonly enableUiMockups?: boolean | undefined;
  readonly contextPreset?: DiscussionContextPreset | undefined;
  readonly attachedSkills: readonly string[];
  readonly imagePaths?: readonly string[] | undefined;
  readonly workspaceId: string | null;
  readonly workspaceName: string | null;
  readonly workspacePath: string | null;
}

export interface DiscussionPlanLaunchPatch {
  readonly planId?: string | null | undefined;
  readonly runId: string;
  readonly executionMode: string;
  readonly title: string;
  readonly launchedAtMs?: number | null | undefined;
}

export interface UpdateDiscussionSessionRequest {
  readonly title?: string | null | undefined;
  readonly favorite?: boolean | null | undefined;
  readonly adrReceipt?: DiscussionAdrReceipt | null | undefined;
  readonly planLaunch?: DiscussionPlanLaunchPatch | null | undefined;
}

export interface DiscussionExtensionDecisionRequest {
  readonly approve: boolean;
  readonly extraRounds?: number | null | undefined;
}

export type DiscussionEpochTerminationReason =
  | 'converged'
  | 'max_rounds_reached'
  | 'user_stopped'
  | 'failed';

export type DiscussionConsensusOutcome =
  | 'explicit_consensus'
  | 'remaining_disagreement'
  | 'insufficient_evidence';

export interface DiscussionEpochCompletion {
  readonly epochNumber: number;
  readonly conclusionTurnSeq: number;
  readonly endedAtMs: number;
  readonly terminationReason: DiscussionEpochTerminationReason;
  readonly consensusOutcome: DiscussionConsensusOutcome;
  readonly hasConcreteDisagreement: boolean;
  readonly summaryHeadline: string;
}

export interface DiscussionPendingExtension {
  readonly epochNumber: number;
  readonly suggestedExtraRounds: number;
  readonly reason: string;
  readonly triggerKind: string;
  readonly requestedAtMs: number;
}

export type DiscussionInterventionDisposition = 'current_epoch' | 'next_epoch';

export interface DiscussionInterventionReceipt {
  readonly requestId: string;
  readonly assignedEpoch: number;
  readonly disposition: DiscussionInterventionDisposition;
  readonly committedAtMs: number;
  readonly summaryHeadline: string;
  readonly kind?: DiscussionInterventionKind | null | undefined;
  readonly lifecycle?: DiscussionInterventionLifecycle | null | undefined;
  readonly expectedBoundary?: string | null | undefined;
}

export interface DiscussionPlanLaunchRecord {
  readonly runId: string;
  readonly executionMode: string;
  readonly title: string;
  readonly launchedAtMs: number;
}

export interface DiscussionPlanHistoryItem {
  readonly planId: string;
  readonly planTitle: string;
  readonly planPrompt: string;
  readonly recommendedMode: DiscussionHandoffRecommendedMode;
  readonly moderatorModel: string;
  readonly citedPaths: readonly string[];
  readonly dagBlueprint?: DagBlueprintHandoff | null | undefined;
  readonly generatedAtMs: number;
  readonly launches: readonly DiscussionPlanLaunchRecord[];
}

export interface ResumeDiscussionSessionRequest {
  readonly models?: DiscussionModelsSpec | null | undefined;
  readonly participantModelSwaps?: readonly ParticipantModelSwapInput[] | undefined;
  readonly pauseResolution?: DiscussionPauseResolutionAction | null | undefined;
  readonly extraCallBudget?: number | null | undefined;
}

export interface ForkDiscussionSessionRequest {
  readonly upToTurnSeq: number;
  readonly upToPhaseId?: string | null | undefined;
  readonly branchLabel: string;
  readonly steeringPrompt?: string | null | undefined;
  readonly models?: DiscussionModelsSpec | null | undefined;
  readonly participants?: readonly DiscussionParticipantSpecInput[] | null | undefined;
  readonly moderatorSystemPromptId?: string | null | undefined;
  readonly referenceScope?: DiscussionReferenceScopeInput | null | undefined;
  readonly applyCurrentPromptBundle?: boolean | undefined;
  readonly contextPreset?: DiscussionContextPreset | undefined;
}

export interface PlanDiscussionHandoffRequest {
  readonly additionalInstructions?: string | null | undefined;
}

export interface DiscussionPlanHandoffResponse {
  readonly sessionId: string;
  readonly planId?: string | null | undefined;
  readonly moderatorModel: string;
  readonly planTitle: string;
  readonly planPrompt: string;
  readonly recommendedMode: DiscussionHandoffRecommendedMode;
  readonly citedPaths: readonly string[];
  readonly dagBlueprint?: DagBlueprintHandoff | null | undefined;
  readonly generatedAtMs: number;
}

export interface DiscussionPlanHandoffStartedEvent {
  readonly sessionId: string;
  readonly runId: string;
  readonly moderatorModel: string;
  readonly effect: string;
  readonly turnCount: number;
  readonly citedPaths: readonly string[];
  readonly promptChars: number;
  readonly startedAtMs: number;
}

export interface DiscussionPlanHandoffLiveEvent {
  readonly sessionId: string;
  readonly runId: string;
  readonly elapsedMs: number;
  readonly event: ConsoleChatLiveEvent;
}

export interface DiscussionPlanHandoffErrorEvent {
  readonly sessionId: string;
  readonly code: string;
  readonly message: string;
  readonly retryable: boolean;
}

export type DiscussionPlanHandoffStreamFrame =
  | { readonly kind: 'started'; readonly data: DiscussionPlanHandoffStartedEvent }
  | { readonly kind: 'live_event'; readonly data: DiscussionPlanHandoffLiveEvent }
  | { readonly kind: 'done'; readonly data: DiscussionPlanHandoffResponse }
  | { readonly kind: 'error'; readonly data: DiscussionPlanHandoffErrorEvent };

export interface CreateDiscussionAdrDraftRequest {
  readonly projectSlug?: string | null | undefined;
}

export interface DiscussionAdrDraftResponse {
  readonly sessionId: string;
  readonly moderatorModel: string;
  readonly title: string;
  readonly suggestedPath: string;
  readonly tags: readonly string[];
  readonly markdownBody: string;
  readonly approvalToken: string;
  readonly generatedAtMs: number;
}

export interface CommitDiscussionAdrRequest {
  readonly title: string;
  readonly path: string;
  readonly project?: string | null | undefined;
  readonly tags: readonly string[];
  readonly markdownBody: string;
  readonly approvalToken: string;
  readonly humanApproved: boolean;
}

export interface CommitDiscussionAdrResponse {
  readonly sessionId: string;
  readonly receipt: DiscussionAdrReceipt;
}

export interface VerifyDiscussionCitationsRequest {
  readonly workspacePath: string;
  readonly targets: readonly string[];
}

export interface DiscussionCitationCheckItem {
  readonly rawTarget: string;
  readonly kind: DiscussionCitationKind;
  readonly verified: boolean;
  readonly relativePath: string | null;
  readonly startLine: number | null;
  readonly endLine: number | null;
  readonly totalLines: number | null;
  readonly reason: string | null;
}

export interface VerifyDiscussionCitationsResponse {
  readonly items: readonly DiscussionCitationCheckItem[];
}

export interface ReadDiscussionSourceSnippetRequest {
  readonly workspacePath: string;
  readonly relativePath: string;
  readonly startLine?: number | null | undefined;
  readonly endLine?: number | null | undefined;
}

export interface DiscussionSourceSnippetLine {
  readonly lineNumber: number;
  readonly content: string;
}

export interface DiscussionSourceSnippetResponse {
  readonly relativePath: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly totalLines: number;
  readonly lines: readonly DiscussionSourceSnippetLine[];
}

export interface DiscussionStepRecord {
  readonly stepIndex: number;
  readonly round: number;
  readonly role: DiscussionHarnessRole;
  readonly opening: boolean;
  readonly blindParallel?: boolean | undefined;
  readonly convergenceGate: boolean;
  readonly isSteering: boolean;
  readonly shortLabel: string;
  readonly title: string;
  readonly instruction: string;
  readonly status: DiscussionStepStatus;
}

export interface DiscussionActiveStepRecord {
  readonly stepIndex: number;
  readonly role: DiscussionHarnessRole;
  readonly model: string;
  readonly label: string;
  readonly title: string;
  readonly round: number;
  readonly participantId?: string | null | undefined;
  readonly phaseId?: string | null | undefined;
}

export interface DiscussionTurnRecord {
  readonly turnSeq: number;
  readonly role: DiscussionRole;
  readonly model: string;
  readonly text: string;
  readonly reasoningSummary: string | null;
  readonly jobId: string;
  readonly roundIndex: number;
  readonly stepLabel: string | null;
  readonly isSteering: boolean;
  readonly latencyMs?: number | null | undefined;
  readonly events: readonly ConsoleChatEvent[];
  readonly createdAtMs: number;
}

export interface DiscussionSessionResponse extends DiscussionMultipartySessionFields {
  readonly sessionId: string;
  readonly requestId: string;
  readonly title: string;
  readonly goal: string;
  readonly presetId: string;
  readonly harnessVersion: string;
  readonly status: DiscussionSessionStatus;
  readonly workspaceId: string | null;
  readonly workspaceName: string | null;
  readonly workspacePath: string | null;
  readonly models: DiscussionModelsSpec;
  readonly round1Mode?: DiscussionRound1Mode | null | undefined;
  readonly personas?: DiscussionAppliedPersonas | undefined;
  readonly attachedSkills: readonly string[];
  readonly imagePaths?: readonly string[] | undefined;
  readonly enableWebSearch: boolean;
  readonly enableUiMockups?: boolean | undefined;
  readonly contextPreset?: DiscussionContextPreset | undefined;
  readonly roundCounter: number;
  readonly maxRounds: number;
  readonly steps: readonly DiscussionStepRecord[];
  readonly activeStep: DiscussionActiveStepRecord | null;
  readonly activeSteps?: readonly DiscussionActiveStepRecord[] | undefined;
  readonly turns: readonly DiscussionTurnRecord[];
  readonly liveEvents: readonly ConsoleChatLiveEvent[];
  readonly unavailableMessage: string | null;
  readonly stoppedByUser: boolean;
  readonly pendingInterventionsCount: number;
  readonly favorite: boolean;
  readonly revision: number;
  readonly parentSessionId?: string | null | undefined;
  readonly forkedFromTurnSeq?: number | null | undefined;
  readonly branchLabel?: string | null | undefined;
  readonly quotaExhaustedRole?: DiscussionHarnessRole | null | undefined;
  readonly adrReceipt?: DiscussionAdrReceipt | null | undefined;
  readonly compactions?: readonly DiscussionCompactionItem[] | undefined;
  readonly epochCompletions?: readonly DiscussionEpochCompletion[] | undefined;
  readonly latestCompletion?: DiscussionEpochCompletion | null | undefined;
  readonly pendingExtension?: DiscussionPendingExtension | null | undefined;
  readonly lastInterventionReceipt?: DiscussionInterventionReceipt | null | undefined;
  readonly planHistory?: readonly DiscussionPlanHistoryItem[] | undefined;
  readonly startedAtMs: number;
  readonly stepStartedAtMs: number | null;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface DiscussionSessionSummary {
  readonly sessionId: string;
  readonly title: string;
  readonly goal: string;
  readonly presetId: string;
  readonly status: DiscussionSessionStatus;
  readonly workspaceId: string | null;
  readonly workspaceName: string | null;
  readonly workspacePath: string | null;
  readonly models: DiscussionModelsSpec;
  readonly round1Mode?: DiscussionRound1Mode | null | undefined;
  readonly attachedSkills: readonly string[];
  readonly contextPreset?: DiscussionContextPreset | undefined;
  readonly roundCounter: number;
  readonly maxRounds: number;
  readonly turnCount: number;
  readonly unavailableMessage: string | null;
  readonly stoppedByUser: boolean;
  readonly favorite: boolean;
  readonly revision: number;
  readonly parentSessionId?: string | null | undefined;
  readonly forkedFromTurnSeq?: number | null | undefined;
  readonly branchLabel?: string | null | undefined;
  readonly latestCompletion?: DiscussionEpochCompletion | null | undefined;
  readonly pendingExtension?: DiscussionPendingExtension | null | undefined;
  readonly planCount?: number | undefined;
  readonly startedAtMs: number;
  readonly stepStartedAtMs: number | null;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface DiscussionListResponse {
  readonly sessions: readonly DiscussionSessionSummary[];
}

export interface DiscussionDeleteResponse {
  readonly sessionId: string;
  readonly deleted: boolean;
}

export interface DiscussionStreamLiveEvent {
  readonly sessionId: string;
  readonly revision: number;
  readonly stepIndex: number;
  readonly role: DiscussionHarnessRole;
  readonly event: ConsoleChatLiveEvent;
}

export interface DiscussionStreamDone {
  readonly sessionId: string;
  readonly revision: number;
  readonly status: DiscussionSessionStatus;
}

export type DiscussionStreamFrame =
  | { readonly kind: 'snapshot'; readonly session: DiscussionSessionResponse }
  | { readonly kind: 'live_event'; readonly liveEvent: DiscussionStreamLiveEvent }
  | { readonly kind: 'done'; readonly done: DiscussionStreamDone };

export {
  toWireNotificationCategory,
  toWireNotificationTargetMode,
  type ConsoleNotificationCategory,
  type ConsoleNotificationEventKind,
  type ConsoleNotificationItem,
  type ConsoleNotificationListResponse,
  type ConsoleNotificationMutationResponse,
  type ConsoleNotificationPubSubEvent,
  type ConsoleNotificationTargetMode,
  type ConsoleNotificationTone,
  type ConsoleNotificationTriageAction,
  type ConsoleNotificationTriageResponse,
  type PublishConsoleNotificationRequest,
  type TriageConsoleNotificationsRequest,
  type WireConsoleNotificationCategory,
  type WireConsoleNotificationTargetMode,
} from './notificationTypes';
export type {
  CliExecutionUsageReceipt,
  ConsoleDagRunConvergenceResponse,
  ConvergenceLoopSpec,
  ConvergenceRoundRecord,
  DagBlueprintDraftItem,
  DagBlueprintHandoff,
  DagBlueprintRecommendedSlot,
  DagBlueprintSlice,
  DagRunCircuitTrippedKind,
  DagRunReviewerVerdict,
  DagRunTaskLane,
  DagRunVerifierOutcome,
  EdgeDispatchedPromptReceipt,
  StructuredHandoffAcceptanceItem,
  StructuredHandoffPacket,
} from './dagConvergenceTypes';
export type {
  AutopilotCoverageAnswerInput,
  AutopilotCoverageAxis,
  AutopilotCoverageQuestion,
  AutopilotCoverageStatus,
  AutopilotPreflightCoverageRequest,
  AutopilotPreflightCoverageResponse,
  ConsoleDoctorActionRequest,
  ConsoleDoctorReceiptResponse,
  ConsoleDoctorStepResult,
  ConsoleMcpRegistryProbeResponse,
  ConsoleMcpRegistryProbeStatus,
  ConsoleMcpRegistryResponse,
  ConsoleMcpServerItem,
  ConsoleSystemHealthResponse,
  DagMemoryAdmissionReceipt,
  DecideDeferredMemoryRequest,
  DeferredMemoryDecisionItem,
  DiscoveredMcpCandidateItem,
  DiscoveredMcpCandidatesResponse,
  DoctorActionKind,
  DoctorReceiptStatus,
  McpPinnedTool,
  McpPinnedToolAccess,
  McpAccessClass,
  McpDiscoverySource,
  McpRegistryTransport,
  McpRoleScopeTarget,
  McpScope,
  MemoryAdmissionDisposition,
  MemoryDeferredDecisionAction,
  MemoryDeferredResolutionStatus,
  MemoryProvenance,
  PendingMemoryAdmissionsResponse,
  ResolveMcpRoleMountRequest,
  ResolveMcpRoleMountResponse,
  SubsystemHealthEntry,
  SubsystemHealthState,
  SubsystemId,
  SubsystemTier,
  UpsertMcpRegistryServerRequest,
} from './wave2ConsoleTypes';
