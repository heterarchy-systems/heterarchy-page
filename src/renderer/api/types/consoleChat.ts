// Domain API types (consoleChat) — split from src/renderer/api/types.ts.


import type { AssignmentId, DagRevision, GoalId, LocationId, LocationRevision, NodeId, ScopeRevision, SnapshotId, WorkspaceId, WorkspaceRevision } from '../../../shared/ids';
import type { McpLiveCallEntry, MountedMcpReceiptItem, RunMcpExecutionReceipt } from './mcpReceipt';
import type { AllowedImageMediaType, ConsoleChatApprovalMode, LaunchLedgerStatus, WorkspaceSkillScope } from './primitives';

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

export interface ChatLiveStatusView {
  readonly actionLabel: string;
  readonly detail: string | null;
  readonly textPreview: string | null;
  readonly mountedMcpServers?: readonly MountedMcpReceiptItem[] | undefined;
  readonly liveMcpCalls?: readonly McpLiveCallEntry[] | undefined;
}

export interface ConsoleChatStreamStartedEvent {
  readonly threadId: string;
  readonly provider: string;
  readonly modelId: string;
  readonly effect: string;
  readonly workspaceBound: boolean;
  readonly webSearchEnabled: boolean;
  readonly mountedMcpServers: readonly MountedMcpReceiptItem[];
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
  readonly approvalMode: ConsoleChatApprovalMode;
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
  readonly mcpReceipt: RunMcpExecutionReceipt | null;
}

export interface ConsoleChatDeleteResponse {
  readonly threadId: string;
  readonly deletedMessages: number;
}

export type ConsoleItemMetaKind =
  | 'thread'
  | 'dag'
  | 'discussion'
  | 'workspace'
  | 'organization';

export interface ConsoleItemMeta {
  readonly itemKind: ConsoleItemMetaKind;
  readonly itemId: string;
  readonly workspaceId: string | null;
  readonly customTitle: string | null;
  readonly isFavorite: boolean;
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
