import type { ForgeWorkspaceScope, SwarmRunMode } from './types';
import type { ConsoleChatRequest, CreateDiscussionSessionRequest } from './types';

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
  readonly trigger: ScheduledTrigger | null;
  readonly action: ScheduledAction | null;
  readonly nextRunAtMs: number | null;
  readonly lastOccurrence: ScheduledOccurrence | null;
}

export type ScheduledTrigger =
  | { readonly kind: 'once'; readonly runAtMs: number; readonly timezone: string }
  | { readonly kind: 'cron'; readonly cronExpression: string; readonly timezone: string };

export type ScheduledExecutionKind = 'chat' | 'discussion' | 'swarm';
export type ScheduledOccurrenceStatus =
  | 'queued'
  | 'waiting_executor'
  | 'skipped'
  | 'blocked'
  | 'dispatching'
  | 'run_created'
  | 'running'
  | 'completed'
  | 'failed'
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
}

export interface ScheduledComposerAgentSlotSpec {
  readonly slotIndex: number;
  readonly rosterName: string;
  readonly role: 'COORDINATOR' | 'WORKER' | 'VERIFIER' | 'LEADER_CANDIDATE';
  readonly provider: 'codex' | 'agy' | 'claude';
  readonly modelId: string;
  readonly effect: string;
  readonly selectionMode: 'auto' | 'manual' | null;
  readonly selectionReason: string | null;
  readonly writeFiles: readonly string[] | null;
  readonly objective: string | null;
  readonly allowSubagents: boolean | null;
}

export interface ScheduledSwarmConfig {
  readonly scope: ForgeWorkspaceScope;
  readonly authority: {
    readonly writer_lease_id: string;
    readonly expected_lease_revision: number;
    readonly participant_id: string;
  } | null;
  readonly mode: SwarmRunMode;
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
}

export type ScheduledAction =
  | { readonly kind: 'chat'; readonly request: ConsoleChatRequest }
  | { readonly kind: 'discussion'; readonly request: CreateDiscussionSessionRequest }
  | { readonly kind: 'swarm'; readonly request: ScheduledSwarmConfig };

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

export interface ScheduledClaimResponse {
  readonly claimed: boolean;
  readonly occurrence: ScheduledOccurrence | null;
  readonly claimToken: string | null;
  readonly action: ScheduledAction | null;
}

export interface ScheduledOccurrenceReportRequest {
  readonly claimToken: string;
  readonly status: Extract<
    ScheduledOccurrenceStatus,
    'run_created' | 'running' | 'completed' | 'failed' | 'dispatch_unknown' | 'blocked'
  >;
  readonly executionId: string | null;
  readonly error: string | null;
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
}
