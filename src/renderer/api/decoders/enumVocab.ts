// Domain decoders (enumVocab) — split from src/renderer/api/decoders.ts.

import { ORCHESTRATION_RUN_STATES } from '../../../shared/executionContracts';
import type { DagLineageKind, DagNodeLifecycle, DagNodeStatus, DagRunDriverStatus, DagRunEventAuthorKind, DagRunMemberState, DagRunPanelSeatKind, DagRunRoleKind, DagRunState, DagRunTerminalDisposition, DagRunVerdictOutcome, DagRunWorkspaceMode, ForgeActivityLiveness, ForgeActivityState, ForgeCanonicalDagStatus, ForgeDashboardDagNodeStatus, ForgeDashboardDagSourceState, ForgeGoalStatusKind, ForgeGoalVerificationKind, ForgePrincipalKind, LaunchLedgerStatus, LaunchUnknownReason, LocationState, RealtimeEventKind, RealtimeResyncUnitReason, SettlementJournalState, WorkspaceSkillScope } from '../types';

export const LOCATION_STATES: readonly LocationState[] = ['enabled', 'disabled'];

export const FORGE_ACTIVITY_STATES: readonly ForgeActivityState[] = ['open', 'closed', 'interrupted'];

export const FORGE_ACTIVITY_LIVENESSES: readonly ForgeActivityLiveness[] = [
  'available',
  'live',
  'expired',
  'closed',
  'interrupted',
];

export const FORGE_GOAL_STATUS_KINDS: readonly ForgeGoalStatusKind[] = [
  'active',
  'paused',
  'blocked',
  'completed',
  'failed',
  'cancelled',
];

export const FORGE_GOAL_VERIFICATION_KINDS: readonly ForgeGoalVerificationKind[] = [
  'execution_succeeded',
  'file_present',
  'change_set_sealed',
  'checkpoint_ready',
];

export const DASHBOARD_DAG_SOURCE_STATES: readonly ForgeDashboardDagSourceState[] = [
  'current',
  'unknown',
  'stale',
];

export const DASHBOARD_DAG_NODE_STATUSES: readonly ForgeDashboardDagNodeStatus[] = [
  'pending',
  'running',
  'stopped',
  'verified',
  'failed',
  'unknown',
];

export const CANONICAL_DAG_STATUSES: readonly ForgeCanonicalDagStatus[] = [
  'pending',
  'settled',
  'unknown',
];

export const DAG_NODE_LIFECYCLES: readonly DagNodeLifecycle[] = [
  'pending',
  'active',
  'blocked',
  'completed',
  'failed',
  'skipped',
  'cancelled',
];

export const DAG_NODE_STATUSES: readonly DagNodeStatus[] = [
  'pending',
  'ready',
  'active',
  'blocked',
  'completed',
  'failed',
  'skipped',
  'cancelled',
];

export const DAG_LINEAGE_KINDS: readonly DagLineageKind[] = ['split', 'replace', 'merge'];

export const SETTLEMENT_JOURNAL_STATES: readonly SettlementJournalState[] = [
  'prepared',
  'applied',
  'recovery_required',
];

export const FORGE_PRINCIPAL_KINDS: readonly ForgePrincipalKind[] = [
  'trusted_stdio',
  'direct_token',
  'oauth_grant',
];

export const LAUNCH_LEDGER_STATUSES: readonly LaunchLedgerStatus[] = [
  'PREPARED',
  'NOT_STARTED',
  'SPAWNED',
  'EXITED',
  'UNKNOWN',
];

export const LAUNCH_UNKNOWN_REASONS: readonly LaunchUnknownReason[] = [
  'BOOT_RECOVERY_AFTER_SPAWN',
  'EXECUTION_TIMED_OUT',
  'OWNERSHIP_MISMATCH',
  'FORCED_TERMINATION',
];

export const DAG_RUN_STATES: readonly DagRunState[] = ORCHESTRATION_RUN_STATES;

export const DAG_RUN_ROLE_KINDS: readonly DagRunRoleKind[] = [
  'COORDINATOR',
  'RESEARCHER',
  'WORKER',
  'REVIEWER',
  'VERIFIER',
  'SYNTHESIZER',
  'HELPER',
  'MONITOR',
];

export const DAG_RUN_WORKSPACE_MODES: readonly DagRunWorkspaceMode[] = ['INHERIT', 'SHARE', 'BRANCH'];

export const DAG_RUN_MEMBER_STATES: readonly DagRunMemberState[] = [
  'WAITING',
  'WAKE_QUEUED',
  'WORKING',
  'SUSPENDED_QUOTA',
  'STOPPED',
  'KILLED',
];

export const DAG_RUN_EVENT_AUTHOR_KINDS: readonly DagRunEventAuthorKind[] = ['MEMBER', 'SYSTEM'];

export const DAG_RUN_PANEL_SEAT_KINDS: readonly DagRunPanelSeatKind[] = ['AUTHOR', 'VERIFIER'];

export const DAG_RUN_VERDICT_OUTCOMES: readonly DagRunVerdictOutcome[] = [
  'ACCEPTED',
  'REJECTED',
  'NEEDS_CHANGES',
];

export const DAG_RUN_DRIVER_STATUSES: readonly DagRunDriverStatus[] = ['RUNNING', 'PAUSED', 'IDLE'];

export const DAG_RUN_TERMINAL_DISPOSITIONS: readonly DagRunTerminalDisposition[] = [
  'DELIVERED',
  'NEEDS_USER_DECISION',
  'HOLD_UNRESOLVED',
];

export const REALTIME_EVENT_KINDS: readonly RealtimeEventKind[] = [
  'agent_state_changed',
  'agent_profile_state_changed',
  'logical_session_changed',
  'team_changed',
  'membership_changed',
  'leadership_changed',
  'provisioning_state_changed',
  'approval_request_changed',
  'approval_decision_changed',
  'approval_policy_changed',
  'agent_request_state_changed',
  'scheduling_changed',
  'workspace_scope_changed',
  'reviewer_assignment_changed',
  'reviewer_verdict_recorded',
  'execution_snapshot_committed',
  'dag_run_changed',
  'dag_run_member_state_changed',
  'dag_run_event_posted',
  'dag_run_verdict_recorded',
  'settlement_projected',
];

export const REALTIME_RESYNC_REASONS: readonly RealtimeResyncUnitReason[] = [
  'hub_closed',
  'server_shutdown',
  'access_revoked',
  'authority_unavailable',
  'observation_gap',
];

export const WORKSPACE_SKILL_SCOPES: readonly WorkspaceSkillScope[] = ['workspace', 'global', 'plugin'];
