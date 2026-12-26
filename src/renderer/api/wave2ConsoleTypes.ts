import type { DagRunId, WorkspaceId } from '../../shared/ids';
import type { DagRunTaskLane } from './dagConvergenceTypes';
import type { DagRunAcceptanceCriterionInput } from './dagRunDriverTypes';
import type { DiscussionAdrReceipt } from './types/primitives';

/** S5 Core vs Auxiliary Console health classification. */
export type SubsystemTier = 'CORE' | 'AUXILIARY';

export type SubsystemId =
  | 'core_forge'
  | 'core_orchestration'
  | 'aux_notifications'
  | 'aux_alexandria'
  | 'aux_codegraph'
  | 'aux_runner';

export type SubsystemHealthState = 'HEALTHY' | 'DEGRADED' | 'OFFLINE';

export type DoctorActionKind =
  | 'verify_workspace_scope'
  | 'reconcile_notifications'
  | 'probe_alexandria_readiness'
  | 'probe_codegraph_readiness';

export type DoctorReceiptStatus = 'SUCCEEDED' | 'DEGRADED' | 'FAILED' | 'SKIPPED';

export interface SubsystemHealthEntry {
  readonly subsystem: SubsystemId;
  readonly tier: SubsystemTier;
  readonly status: SubsystemHealthState;
  readonly reasonCode: string;
  readonly summary: string;
  readonly impact: string | null;
  readonly latencyMs: number | null;
  readonly recommendedAction: DoctorActionKind | null;
}

export interface ConsoleSystemHealthResponse {
  readonly overallStatus: SubsystemHealthState;
  readonly coreOperational: boolean;
  readonly degradedAuxiliaryCount: number;
  readonly checkedAtMs: number;
  readonly core: readonly SubsystemHealthEntry[];
  readonly auxiliary: readonly SubsystemHealthEntry[];
  readonly availableDoctorActions: readonly DoctorActionKind[];
}

export interface ConsoleDoctorActionRequest {
  readonly action: DoctorActionKind;
  readonly projectId?: string | null | undefined;
  readonly requestId?: string | null | undefined;
}

export interface ConsoleDoctorStepResult {
  readonly name: string;
  readonly status: DoctorReceiptStatus;
  readonly reasonCode: string;
  readonly detail: string;
}

export interface ConsoleDoctorReceiptResponse {
  readonly receiptId: string;
  readonly action: DoctorActionKind;
  readonly idempotent: boolean;
  readonly status: DoctorReceiptStatus;
  readonly subsystem: SubsystemId | null;
  readonly beforeStatus: SubsystemHealthState | null;
  readonly afterStatus: SubsystemHealthState | null;
  readonly summary: string;
  readonly executedAtMs: number;
  readonly steps: readonly ConsoleDoctorStepResult[];
  readonly recommendedCommands: readonly string[];
}

/** G1 Autopilot 3-axis preflight goal coverage gate contracts. */
export type AutopilotCoverageAxis =
  | 'modification_scope'
  | 'preservation_invariants'
  | 'acceptance_criteria';

export type AutopilotCoverageStatus = 'complete' | 'needs_interview' | 'skipped_by_expert';

export interface AutopilotCoverageAnswerInput {
  readonly axis: AutopilotCoverageAxis;
  readonly answer: string;
}

export interface AutopilotCoverageQuestion {
  readonly axis: AutopilotCoverageAxis;
  readonly prompt: string;
  readonly suggestedOptions: readonly string[];
}

export interface AutopilotPreflightCoverageRequest {
  readonly goalPrompt: string;
  readonly explicitAcceptanceCriteria?: readonly DagRunAcceptanceCriterionInput[] | undefined;
  readonly interviewAnswers?: readonly AutopilotCoverageAnswerInput[] | undefined;
  readonly skipInterview?: boolean | undefined;
  readonly taskLane?: DagRunTaskLane | null | undefined;
}

export interface AutopilotPreflightCoverageResponse {
  readonly status: AutopilotCoverageStatus;
  readonly readyToLaunch: boolean;
  readonly coveredAxes: readonly AutopilotCoverageAxis[];
  readonly missingAxes: readonly AutopilotCoverageAxis[];
  readonly interviewQuestions: readonly AutopilotCoverageQuestion[];
  readonly compiledAcceptanceCriteria: readonly DagRunAcceptanceCriterionInput[];
  readonly taskLane: DagRunTaskLane | null;
}

/** G5 DAG Settlement Memory Admission & Decision Inbox promotion contracts. */
export type MemoryAdmissionDisposition =
  | 'ADMITTED_AUTO'
  | 'DEFERRED_TO_DECISION_INBOX'
  | 'REJECTED_EPHEMERAL';

export type MemoryDeferredResolutionStatus =
  | 'PENDING'
  | 'PROMOTED'
  | 'DEFERRED_HOLD'
  | 'DISCARDED';

export type MemoryDeferredDecisionAction = 'promote_to_alexandria' | 'hold' | 'discard';

export interface MemoryProvenance {
  readonly dagRunId: DagRunId;
  readonly workspaceId: WorkspaceId;
  readonly convergedCommitOid: string;
  readonly eventSeqStart: number;
  readonly eventSeqEnd: number;
  readonly verificationReceiptSha256: string;
}

export interface DeferredMemoryDecisionItem {
  readonly decisionId: string;
  readonly dagRunId: DagRunId;
  readonly workspaceId: WorkspaceId;
  readonly candidateSlug: string;
  readonly title: string;
  readonly targetPath: string;
  readonly tags: readonly string[];
  readonly markdownBody: string;
  readonly rationale: string;
  readonly idempotencyKey: string;
  readonly provenance: MemoryProvenance;
  readonly eventSeqRange: string;
  readonly status: MemoryDeferredResolutionStatus;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface PendingMemoryAdmissionsResponse {
  readonly items: readonly DeferredMemoryDecisionItem[];
}

export interface DecideDeferredMemoryRequest {
  readonly action: MemoryDeferredDecisionAction;
  readonly title?: string | null | undefined;
  readonly targetPath?: string | null | undefined;
  readonly tags?: readonly string[] | null | undefined;
  readonly markdownBody?: string | null | undefined;
}

export interface DagMemoryAdmissionReceipt {
  readonly candidateSlug: string;
  readonly disposition: MemoryAdmissionDisposition;
  readonly idempotencyKey: string;
  readonly rationale: string;
  readonly provenance: MemoryProvenance;
  readonly eventSeqRange: string;
  readonly alexandriaReceipt: DiscussionAdrReceipt | null;
  readonly deferredDecisionId: string | null;
  readonly deferredStatus: MemoryDeferredResolutionStatus | null;
  readonly replayed: boolean;
}

/** R2 Pre-Registered Unified MCP Catalog & Role-Scope Mount contracts. */
export type McpRegistryTransport = 'stdio' | 'streamable_http';

export type McpAccessClass = 'read_only' | 'write_capable';

export type McpScope = 'global' | 'workspace';
export type McpPinnedToolAccess = 'READ' | 'WRITE';

export interface McpPinnedTool {
  readonly toolName: string;
  readonly inputSchemaHash: string;
  readonly access: McpPinnedToolAccess;
}

export type McpDiscoverySource =
  | 'heterarchy_builtin'
  | 'codex_global'
  | 'claude_global'
  | 'antigravity_global'
  | 'workspace_config';

export type McpRoleScopeTarget =
  | 'chat'
  | 'COORDINATOR'
  | 'RESEARCHER'
  | 'WORKER'
  | 'HELPER'
  | 'REVIEWER'
  | 'VERIFIER'
  | 'SYNTHESIZER';

export interface ConsoleMcpServerItem {
  readonly serverId: string;
  readonly displayName: string;
  readonly transport: McpRegistryTransport;
  readonly command: string | null;
  readonly args: readonly string[];
  readonly url: string | null;
  readonly envKeys: readonly string[];
  readonly accessClass: McpAccessClass;
  readonly scope: McpScope;
  readonly workspaceIds: readonly string[];
  readonly enabled: boolean;
  readonly pinnedTools: readonly McpPinnedTool[];
  readonly description: string;
  readonly updatedAtMs: number;
}

export interface ConsoleMcpRegistryResponse {
  readonly servers: readonly ConsoleMcpServerItem[];
  readonly catalogProfileHash: string;
  readonly runnerSyncStatus: 'not_checked' | 'applied' | 'pending';
  readonly runnerSyncSnapshotHash: string | null;
  readonly discoveredCandidates?: readonly DiscoveredMcpCandidateItem[] | undefined;
}

export type ConsoleMcpRegistryProbeStatus =
  | 'ready'
  | 'auth_pending'
  | 'unverified'
  | 'unavailable'
  | 'not_synced'
  | 'disabled';
export interface ConsoleMcpRegistryProbeResponse {
  readonly serverId: string;
  readonly status: ConsoleMcpRegistryProbeStatus;
  readonly toolsCount: number | null;
}
export interface UpsertMcpRegistryServerRequest {
  readonly serverId: string;
  readonly displayName?: string | null | undefined;
  readonly transport: McpRegistryTransport;
  readonly command?: string | null | undefined;
  readonly args?: readonly string[] | undefined;
  readonly url?: string | null | undefined;
  readonly envKeys?: readonly string[] | undefined;
  readonly accessClass: McpAccessClass;
  readonly scope: McpScope;
  readonly workspaceIds?: readonly string[] | undefined;
  readonly enabled: boolean;
  /** Omitted or null preserves the current pins. An explicit empty array clears them. */
  readonly pinnedTools?: readonly McpPinnedTool[] | null | undefined;
  readonly description?: string | undefined;
}

export interface ResolveMcpRoleMountRequest {
  readonly role: McpRoleScopeTarget;
  readonly requestedServerIds?: readonly string[] | null | undefined;
  readonly workspaceId?: string | null | undefined;
}

export interface ResolveMcpRoleMountResponse {
  readonly role: McpRoleScopeTarget;
  readonly workspaceId: string | null;
  readonly readOnlyEnforced: boolean;
  readonly mountedServers: readonly ConsoleMcpServerItem[];
  readonly outOfScopeServerIds: readonly string[];
  readonly excludedServerIds: readonly string[];
  readonly mcpProfileHash: string;
}

export interface DiscoveredMcpCandidateItem {
  readonly serverId: string;
  readonly displayName: string;
  readonly source: McpDiscoverySource;
  readonly sourcePath: string;
  readonly transport: McpRegistryTransport;
  readonly command: string | null;
  readonly args: readonly string[];
  readonly url: string | null;
  readonly envKeys: readonly string[];
  readonly suggestedAccessClass: McpAccessClass;
  readonly suggestedScope: McpScope;
  readonly suggestedWorkspaceIds: readonly string[];
  readonly description: string;
  readonly alreadyRegistered: boolean;
  readonly importable: boolean;
  readonly unimportableReason: string | null;
}

export interface DiscoveredMcpCandidatesResponse {
  readonly candidates: readonly DiscoveredMcpCandidateItem[];
}
