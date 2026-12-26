// Domain API types (primitives) — split from src/renderer/api/types.ts.


import type { ExecutionPlanKind, OrchestrationRunState, StaffingPolicyKind } from '../../../shared/executionContracts';
import type { DagRunId, DagRunRevision, LocationId, LocationRevision, RequestId, WorkspaceId, WorkspaceRevision } from '../../../shared/ids';

export type { ExecutionPlanKind, StaffingPolicyKind } from '../../../shared/executionContracts';
export type { AgentProfile, CliEngine, ExecutionPreference, ProfileCreationOrigin, ProfileLifecycleState, ProfileMutationKind, ProfileProviderFamily, UpdateProfileConfigRequest, UpdateProfileConfigResponse } from '../profileTypes';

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

export interface DagRunPrincipalIdentity {
  readonly kind: ForgePrincipalKind;
  readonly id: string;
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

export interface DeleteDagRunResponse {
  readonly workspaceId: WorkspaceId;
  readonly dagRunId: DagRunId;
  readonly deleted: boolean;
}

export interface DagRunExecutionPermissions {
  readonly allowWorkspaceWrite: boolean;
  readonly allowLocalShell: boolean;
  readonly allowNetwork: boolean;
}

export type ConsoleChatApprovalMode = 'read-only' | 'workspace-write' | 'full-access';

export type AllowedImageMediaType = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';

export type DiscussionSessionStatus = 'running' | 'completed' | 'partial' | 'unavailable';

export type DiscussionStepStatus = 'pending' | 'running' | 'completed' | 'stopped' | 'failed';

export type DiscussionHandoffRecommendedMode = 'dag';

export type DiscussionCitationKind = 'file' | 'url';

export interface DiscussionAdrReceipt {
  readonly noteId: string;
  readonly path: string;
  readonly contentHash: string;
  readonly wikilink: string;
  readonly savedAtMs: number;
}
