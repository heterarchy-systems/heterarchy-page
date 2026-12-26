import type { ConsoleChatRequest } from './types/consoleChat';
import type { CreateDiscussionSessionRequest } from './types/discussion';
import type { DagSettlementMode } from './dagRunDriverTypes';
import type { ForgeWorkspaceScope } from './types/primitives';

export type ScheduleCreatorKind = 'user' | 'agent_mcp' | 'discussion_handoff';
export type ScheduleApprovalState = 'approved' | 'pending_ceo_approval' | 'rejected';
export type ScheduleApprovalDecision = 'approve' | 'reject';
export type ScheduleOccurrenceResolution = 'mark_failed' | 'mark_completed';
export type ScheduleOnParkedPolicy = 'skip' | 'continue' | 'safe_mode_tick';

export interface ScheduleLivenessProjection {
  readonly consecutiveFailures: number;
  readonly consecutiveDegradedCount: number;
  readonly maxConsecutiveFailures: number;
  readonly circuitOpenAtMs: number | null;
  readonly lastHealthyAtMs: number | null;
  readonly deadmanAlertedAtMs: number | null;
  readonly forcedFullAuditEveryK?: number | null | undefined;
  readonly tier0TickCount?: number | undefined;
  readonly tier0ScoutMissCount?: number | undefined;
}

export interface ScheduledJobItem {
  readonly scheduleId: string;
  readonly title: string;
  readonly workspaceId: string | null;
  readonly workspaceName: string;
  readonly promptText: string;
  readonly cronExpression: string;
  readonly frequencyLabel: string;
  readonly skillPackageId: string | null;
  readonly enabled: boolean;
  readonly lastRunAtMs: number | null;
  readonly lastRunStatus: string | null;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
  readonly teamId: string | null;
  readonly teamName: string | null;
  /** Native Organization owning `teamId`; null for no team or a legacy workspace team. Never set without `teamId`. */
  readonly organizationId: string | null;
  readonly organizerProfileId?: string | null | undefined;
  readonly organizerName?: string | null | undefined;
  readonly organizerRole?: string | null | undefined;
  readonly createdByKind: ScheduleCreatorKind;
  readonly sourceSessionId: string | null;
  readonly approvalState: ScheduleApprovalState;
  readonly escalationReason: string | null;
  readonly injectPriorSummary: boolean;
  readonly trigger: ScheduledTrigger | null;
  readonly action: ScheduledAction | null;
  readonly nextRunAtMs: number | null;
  readonly lastOccurrence: ScheduledOccurrence | null;
  readonly recentOccurrences: readonly ScheduledOccurrence[];
  readonly onParked?: ScheduleOnParkedPolicy | undefined;
  readonly maxTickDurationSeconds?: number | null | undefined;
  readonly maxConsecutiveFailures?: number | null | undefined;
  readonly liveness?: ScheduleLivenessProjection | null | undefined;
}

export type ScheduledTrigger =
  | { readonly kind: 'once'; readonly runAtMs: number; readonly timezone: string }
  | { readonly kind: 'cron'; readonly cronExpression: string; readonly timezone: string };

export type ScheduledExecutionKind = 'chat' | 'discussion' | 'dag';
export type ScheduledOccurrenceStatus =
  | 'waiting_executor'
  | 'skipped'
  | 'blocked'
  | 'dispatching'
  | 'run_created'
  | 'running'
  | 'completed'
  | 'failed'
  | 'parked'
  | 'dispatch_unknown';

export interface ScheduledOccurrence {
  readonly occurrenceId: string;
  readonly scheduleId: string;
  readonly status: ScheduledOccurrenceStatus;
  readonly dueAtMs: number;
  readonly updatedAtMs: number;
  readonly executionKind: ScheduledExecutionKind;
  readonly executionId: string | null;
  readonly error: string | null;
  readonly resultSummary: string | null;
}

export interface ScheduledComposerAgentSlotSpec {
  readonly slotIndex: number;
  readonly rosterName: string;
  readonly role:
    | 'COORDINATOR'
    | 'RESEARCHER'
    | 'WORKER'
    | 'REVIEWER'
    | 'VERIFIER'
    | 'SYNTHESIZER'
    | 'LEADER_CANDIDATE';
  readonly provider: 'codex' | 'agy' | 'claude';
  readonly modelId: string;
  readonly effect: string;
  readonly selectionMode: 'auto' | 'manual' | null;
  readonly selectionReason: string | null;
  readonly writeFiles: readonly string[] | null;
  readonly objective: string | null;
  readonly allowSubagents: boolean | null;
}

export interface ScheduledDagConfig {
  readonly scope: ForgeWorkspaceScope;
  readonly authority: {
    readonly writer_lease_id: string;
    readonly expected_lease_revision: number;
    readonly participant_id: string;
  } | null;
  readonly count: number;
  readonly provider: 'codex' | 'agy' | 'claude';
  readonly model_id: string;
  readonly effect: string;
  readonly prompt: string;
  readonly approval_mode: 'ask_for_approval' | 'approve_for_me' | 'full_access' | null;
  readonly agent_slots: readonly ScheduledComposerAgentSlotSpec[];
  readonly excluded_model_ids: readonly string[];
  readonly workspace_host_path: string | null;
  readonly staged_dag_waves: boolean;
  readonly autonomous_coordinator: boolean;
  readonly settlement_mode?: DagSettlementMode | null | undefined;
  readonly ceo_full_delegation?: boolean | null | undefined;
  readonly allow_degraded_ceo_settlement?: boolean | null | undefined;
}

export type ScheduledAction =
  | { readonly kind: 'chat'; readonly request: ConsoleChatRequest }
  | { readonly kind: 'discussion'; readonly request: CreateDiscussionSessionRequest }
  | { readonly kind: 'dag'; readonly request: ScheduledDagConfig };

export interface ScheduledPendingRun {
  readonly occurrence: ScheduledOccurrence;
  readonly action: ScheduledAction;
  readonly workspaceId: string | null;
  readonly workspaceName: string;
  readonly promptText: string;
  readonly skillIds: readonly string[];
}

export interface ScheduledPendingRunsResponse {
  readonly runs: readonly ScheduledPendingRun[];
}

export interface SchedulesResponse {
  readonly schedules: readonly ScheduledJobItem[];
}

export interface CreateScheduleRequest {
  readonly title: string;
  readonly workspaceId: string | null;
  readonly workspaceName: string;
  readonly promptText: string;
  readonly cronExpression: string;
  readonly frequencyLabel: string;
  readonly skillPackageId: string | null;
  readonly trigger: ScheduledTrigger;
  readonly action: ScheduledAction;
  readonly teamId?: string | null | undefined;
  readonly teamName?: string | null | undefined;
  /** Native Organization of `teamId`; sent only together with `teamId`. */
  readonly organizationId?: string | null | undefined;
  readonly organizerProfileId?: string | null | undefined;
  readonly organizerName?: string | null | undefined;
  readonly organizerRole?: string | null | undefined;
  readonly createdByKind?: ScheduleCreatorKind | undefined;
  readonly sourceSessionId?: string | null | undefined;
  readonly injectPriorSummary?: boolean | undefined;
  readonly requiresCeoApproval?: boolean | undefined;
  readonly escalationReason?: string | null | undefined;
  readonly onParked?: ScheduleOnParkedPolicy | undefined;
  readonly maxTickDurationSeconds?: number | null | undefined;
  readonly maxConsecutiveFailures?: number | null | undefined;
}

export interface UpdateScheduleRequest {
  readonly title: string;
  readonly workspaceId: string | null;
  readonly workspaceName: string;
  readonly frequencyLabel?: string | null | undefined;
  readonly skillPackageId: string | null;
  readonly trigger: ScheduledTrigger;
  readonly action: ScheduledAction;
  readonly teamId?: string | null | undefined;
  readonly teamName?: string | null | undefined;
  /** Native Organization of `teamId`; sent only together with `teamId`. */
  readonly organizationId?: string | null | undefined;
  readonly organizerProfileId?: string | null | undefined;
  readonly organizerName?: string | null | undefined;
  readonly organizerRole?: string | null | undefined;
  readonly injectPriorSummary?: boolean | undefined;
  readonly enabled?: boolean | undefined;
  readonly onParked?: ScheduleOnParkedPolicy | undefined;
  readonly maxTickDurationSeconds?: number | null | undefined;
  readonly maxConsecutiveFailures?: number | null | undefined;
}

export interface ScheduleDiscussionHandoffRequest {
  readonly additionalInstructions?: string | null | undefined;
}

export interface DiscussionScheduleHandoffResponse {
  readonly sessionId: string;
  readonly moderatorModel: string;
  readonly scheduleTitle: string;
  readonly recommendedActionKind: ScheduledExecutionKind;
  readonly triggerKind: 'once' | 'cron';
  readonly cronExpression: string | null;
  readonly offsetMinutes: number | null;
  readonly agendaPrompt: string;
  readonly discussionMaxRounds: number;
  readonly dagWriteAccess: boolean;
  readonly injectPriorSummary: boolean;
  readonly requiresCeoApproval: boolean;
  readonly escalationReason: string | null;
  readonly generatedAtMs: number;
}
