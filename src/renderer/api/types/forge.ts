// Domain API types (forge) — split from src/renderer/api/types.ts.


import type { ActivityId, CommitOid, DagRevision, DagRunId, ForgeOutboxSequence, GoalId, LocationId, LocationRevision, MigrationId, NodeId, SettlementId, Sha256Hex, WorkspaceId, WorkspaceRevision } from '../../../shared/ids';
import type { DagLineageKind, DagNodeLifecycle, DagNodeStatus, ForgePrincipalKind, ForgeWorkspaceScope, LocationState, SettlementJournalState } from './primitives';

export interface HealthzResponse {
  readonly status: 'alive';
  readonly requestId: string;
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
