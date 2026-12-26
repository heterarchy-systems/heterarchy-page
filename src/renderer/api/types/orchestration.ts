// Domain API types (orchestration) — split from src/renderer/api/types.ts.


import type { StaffingPolicyKind } from '../../../shared/executionContracts';
import type { ActivityId, AssignmentId, DagRevision, DagRunEventId, DagRunEventSeq, DagRunId, DagRunMemberId, DagRunPanelId, DagRunVerdictId, GoalId, LocationId, LocationRevision, NodeId, ProfileId, ProfileRevision, RequestId, ScopeRevision, SnapshotId, SseEpoch, SseSequence, WorkspaceId, WorkspaceRevision } from '../../../shared/ids';
import type { ConvergenceLoopSpec, ConvergenceRoundRecord, EdgeDispatchedPromptReceipt } from '../dagConvergenceTypes';
import type { DagRunAcceptanceCriterion, DagRunDriverStatus, DagRunEscalation, DagRunTerminalDisposition, DagSettlementMode, SettlementQualityKind } from '../dagRunDriverTypes';
import type { DagRunMember } from './dagRunEntities';
import type { ForgeDagRunSettlementGetResult } from './forge';
import type { DagRun, DagRunEventAuthorKind, DagRunExecutionPermissions, DagRunPanelSeatKind, DagRunPrincipalIdentity, DagRunVerdictOutcome, DagRunWorkspaceQueryScope, ForgePrincipalKind, LaunchLedgerStatus, LaunchUnknownReason, RealtimeEventKind, RealtimeResyncReason } from './primitives';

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

export interface ForgeCreateDagRunResponse {
  readonly run: DagRun;
  readonly principal: DagRunPrincipalIdentity;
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

export interface ConvergeDagRunResponse {
  readonly run: DagRun;
  readonly settled: boolean;
  readonly gate: DagRunConvergenceGate | null;
}

export interface MixedDagRunOverviewResponse {
  readonly workspaceId: WorkspaceId;
  readonly dagRunId: DagRunId;
  readonly forgeSettlement: ForgeDagRunSettlementGetResult;
  readonly orchestration: DagRunInspection;
}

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
