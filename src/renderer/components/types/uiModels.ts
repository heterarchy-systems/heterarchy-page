import type { ChatLiveStatusView } from '../../api/types/consoleChat';
import type { RunMcpExecutionReceipt } from '../../api/types/mcpReceipt';
import type { SnapshotId } from '../../../shared/ids';
import type {
  DagRunEscalation,
  DagSettlementMode,
  SettlementQualityKind,
} from '../../api/dagRunDriverTypes';
import type { ExecutionPreference } from '../../api/profileTypes';

export type WorkspaceTabId = 'dag' | 'changes';

export type ApprovalMode = 'approve_for_me' | 'ask_for_approval' | 'full_access';

export type SkillScope = 'workspace' | 'global' | 'plugin';

export interface ThreadSummary {
  readonly id: string;
  readonly workspaceId: string;
  readonly goalId: string | null;
  readonly dagRunId: string | null;
  readonly kind?: 'chat' | 'discussion' | 'execution' | undefined;
  readonly executionMode?: 'dag' | undefined;
  readonly status?:
    | 'running'
    | 'completed'
    | 'needs_decision'
    | 'incomplete'
    | 'partial'
    | 'unavailable'
    | undefined;
  readonly title: string;
  /** Precomputed age text; the fallback when `updatedAtMs` is absent (e.g. drafts, fixtures). */
  readonly relativeAge: string;
  /** Last update time; when present the sidebar formats the age at render (locale + clock aware). */
  readonly updatedAtMs?: number | undefined;
  readonly unread: boolean;
  readonly favorite?: boolean | undefined;
  readonly parentThreadId?: string | undefined;
  readonly branchLabel?: string | undefined;
  readonly forkedFromTurnSeq?: number | undefined;
}

export interface ProjectWorkspaceView {
  readonly workspaceId: string;
  readonly locationId: string | null;
  readonly displayName: string;
  readonly locator: string;
  readonly workspaceRevision: number;
  readonly locationRevision: number;
  readonly isLocalDraft?: boolean | undefined;
  readonly threads: readonly ThreadSummary[];
}

export interface WorkspaceSkillView {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly scope: SkillScope;
  readonly relativePath: string;
}

export interface ComposerSlashAction {
  readonly id: string;
  readonly command: string;
  readonly label: string;
  readonly description: string;
}

export interface AgentProfileView {
  readonly profileId: string;
  readonly stableName: string;
  readonly displayName: string;
  readonly providerFamily: string;
  readonly cliEngine?: 'codex' | 'agy' | 'claude' | undefined;
  readonly preferredModel: string | null;
  readonly preferredReasoning: string | null;
  readonly lifecycleState: string;
  readonly baseCapabilities: readonly string[];
  readonly revision: number;
  readonly executionPreference?: ExecutionPreference | null | undefined;
  readonly personaSkillId?: string | null | undefined;
}

export type ThreadMicroAction =
  | {
      readonly id: string;
      readonly kind: 'thought';
      readonly label: string;
    }
  | {
      readonly id: string;
      readonly kind: 'skill';
      readonly skillId: string;
    }
  | {
      readonly id: string;
      readonly kind: 'explored';
      readonly fileCount: number;
    }
  | {
      readonly id: string;
      readonly kind: 'edited';
      readonly filePath: string;
      readonly addedLines: number;
      readonly deletedLines: number;
    };

export interface StreamDisplayState {
  readonly streamKey: string;
  readonly snapshotId: string | null;
  readonly text: string;
  readonly offset: number;
  readonly isCompleted: boolean;
  readonly isStreaming: boolean;
  readonly statusLabel: string;
  readonly errorMessage: string | null;
}

export interface ThreadInlineProgress {
  readonly completedSteps: number;
  readonly totalSteps: number;
  readonly activeWorkers: number;
  readonly activeVerifiers: number;
  /** Live DAG run state, or display terminal state (`COMPLETED` / `NEEDS_DECISION` / `HOLD`). */
  readonly runState: DagRunStateValue | 'COMPLETED' | 'NEEDS_DECISION' | 'HOLD' | null;
}

export interface ChatOrchestrationAgentView {
  readonly agentId: string;
  readonly handle: string;
  readonly roleBadge: string;
  readonly stageLabel: string;
  readonly objective: string;
  readonly status: 'DONE' | 'ACTIVE' | 'WAITING' | 'FAILED' | 'UNKNOWN';
  readonly modelLabel?: string | undefined;
  readonly snapshotId?: SnapshotId | undefined;
  readonly output?: string | undefined;
  readonly detail?: string | undefined;
}

export interface CliChatEventView {
readonly sequence: number;
readonly label: string;
readonly status: string | null;
}

export interface ChatOrchestrationBoardPreviewItem {
  readonly sequence: number;
  readonly author: string;
  readonly target: string;
  readonly text: string;
}

export type OrchestrationTopologyLabelKey =
  | 'dag.liveSync.dagTopology'
  | 'dag.completion.dagTopology';

export interface ChatOrchestrationCardView {
readonly kind?: 'native_run' | undefined;
  readonly mode: 'dag';
  readonly runId: string;
  readonly goalId?: string | undefined;
  readonly title: string;
  readonly agentCount: number;
  /** i18n key, translated at render so the card follows a later locale switch. */
  readonly topologyLabelKey: OrchestrationTopologyLabelKey;
  readonly modelLabel: string;
  readonly effectLabel: string;
  readonly state:
    | 'ACTIVE'
    | 'COMPLETED'
    | 'NEEDS_DECISION'
    | 'HOLD'
    | 'ABORTED'
    | 'FAILED'
    | 'UNKNOWN';
  readonly agents: readonly ChatOrchestrationAgentView[];
  readonly boardPreview?: readonly ChatOrchestrationBoardPreviewItem[] | undefined;
}

export type ChatOrchestrationCard = ChatOrchestrationCardView;

export interface ChatTurnMessageView {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly modelLabel?: string | undefined;
  readonly effectLabel?: string | undefined;
  readonly fastMode?: boolean | undefined;
  readonly attachedSkillIds?: readonly string[] | undefined;
  readonly latencyMs?: number | undefined;
  readonly createdAtMs?: number | undefined;
  readonly executionModeBadge?: string | undefined;
readonly speakerLabel?: string | undefined;
  readonly executionStatus?: 'completed' | 'unavailable' | 'failed' | 'unknown' | undefined;
  readonly executionStatusLabel?: string | undefined;
readonly executionErrorCode?: string | undefined;
readonly reasoningSummary?: string | undefined;
readonly executionEvents?: readonly CliChatEventView[] | undefined;
readonly mcpReceipt?: RunMcpExecutionReceipt | null | undefined;
readonly orchestrationCard?: ChatOrchestrationCard | undefined;
}

export type { ChatLiveStatusView } from '../../api/types/consoleChat';

export interface ActiveThreadView {
  readonly threadId: string;
  readonly title: string;
  readonly promptText: string;
  readonly attachedSkillIds: readonly string[];
  readonly assistantIntro: string;
  readonly microActions: readonly ThreadMicroAction[];
  readonly stream: StreamDisplayState;
  readonly inlineProgress: ThreadInlineProgress | null;
  /** Multi-turn conversational chat messages (present only for normal chat threads). */
  readonly messages?: readonly ChatTurnMessageView[] | undefined;
  /** True while awaiting the assistant reply for the latest user message. */
  readonly awaitingReply?: boolean | undefined;
  /** Thread-scoped live chat progress while awaiting an assistant reply. */
  readonly liveChatStatus?: ChatLiveStatusView | null | undefined;
}

export type DagNodeLifecycleValue =
  | 'pending'
  | 'active'
  | 'blocked'
  | 'completed'
  | 'failed'
  | 'skipped'
  | 'cancelled';

export type DagNodeStatusValue =
  | 'pending'
  | 'ready'
  | 'active'
  | 'blocked'
  | 'completed'
  | 'failed'
  | 'skipped'
  | 'cancelled';

export interface DagNodeView {
  readonly nodeId: string;
  readonly ordinal: number;
  readonly title: string;
  readonly objective: string;
  readonly acceptance: readonly string[];
  readonly lifecycle: DagNodeLifecycleValue;
  readonly lifecycleReason: string | null;
  readonly status: DagNodeStatusValue;
  readonly waitingOn: readonly string[];
  readonly createdAtMs?: number | null;
  readonly updatedAtMs?: number | null;
  readonly revision: number;
  readonly evidenceCount: number | null;
  readonly snapshotId: string | null;
  readonly roleKind?: DagRunRoleKindValue | undefined;
  readonly writeFiles?: readonly string[] | undefined;
  readonly usageReceipt?: CliExecutionUsageReceipt | null | undefined;
}

export interface DagEdgeView {
  readonly upstream: string;
  readonly downstream: string;
}

export type DagLineageKindValue = 'split' | 'replace' | 'merge';

export interface DagLineageView {
  readonly priorNodeId: string;
  readonly successorNodeId: string;
  readonly kind: DagLineageKindValue;
}

export type DagStateView =
  | { readonly kind: 'none' }
  | { readonly kind: 'missing'; readonly goalId: string }
  | {
      readonly kind: 'found';
      readonly goalId: string;
      readonly dagRevision: number;
      readonly headRevision: number;
      readonly nodes: readonly DagNodeView[];
      readonly edges: readonly DagEdgeView[];
      readonly lineage: readonly DagLineageView[];
    };

export interface DagRunHistoryItem {
  readonly dagRunId: string;
  readonly goalId: string;
  readonly title: string;
  readonly dagRevision: number;
  readonly state: 'ACTIVE' | 'COMPLETED' | 'ABORTED';
  readonly updatedAtLabel: string;
  /** Epoch milliseconds when this DAG run was submitted / started. */
  readonly timestampMs?: number | undefined;
  /** Epoch milliseconds when this DAG run completed or was shut down. */
  readonly endedAtMs?: number | undefined;
  readonly favorite?: boolean | undefined;
  readonly nodes: readonly DagNodeView[];
  readonly edges: readonly DagEdgeView[];
  readonly lineage: readonly DagLineageView[];
}

export type DagRunStateValue = OrchestrationRunState;

export type DagRunMemberStateValue =
  | 'WAITING'
  | 'WAKE_QUEUED'
  | 'WORKING'
  | 'SUSPENDED_QUOTA'
  | 'STOPPED'
  | 'KILLED';

export type DagRunRoleKindValue =
  | 'COORDINATOR'
  | 'RESEARCHER'
  | 'WORKER'
  | 'REVIEWER'
  | 'VERIFIER'
  | 'SYNTHESIZER'
  | 'HELPER'
  | 'MONITOR';

export type DagRunWorkspaceModeValue = 'INHERIT' | 'SHARE' | 'BRANCH';

export interface DagRunMemberView {
  readonly memberId: string;
  readonly rosterName: string;
  readonly roleKind: DagRunRoleKindValue;
  readonly workspaceMode: DagRunWorkspaceModeValue;
  readonly worktreePath: string | null;
  readonly memberState: DagRunMemberStateValue;
  readonly profileId: string;
  readonly cliEngine?: 'codex' | 'agy' | 'claude' | undefined;
  readonly preferredModel?: string | null | undefined;
  readonly preferredReasoning?: string | null | undefined;
  readonly modelLabel: string;
  readonly committedSeenSeq: number;
  readonly inflightTargetSeq: number;
  readonly activeSnapshotId: string | null;
  readonly latestSnapshotId?: string | null | undefined;
  readonly snapshotFilter?: Omit<ExecutionSnapshotFilterParams, 'fromOffset'>;
  readonly usageReceipt?: CliExecutionUsageReceipt | null | undefined;
  readonly turnsUsed: number;
}

export interface DagRunEventView {
  readonly eventId: string;
  readonly seq: number;
  readonly authorKind: 'MEMBER' | 'SYSTEM';
  readonly authorName: string;
  readonly recipients: readonly string[];
  readonly mentionsAll: boolean;
  readonly body: string;
  readonly createdAtMs: number;
}

export interface DagRunVerdictView {
  readonly verdictId: string;
  readonly verifierMemberId: string;
  readonly outcome: 'ACCEPTED' | 'REJECTED' | 'NEEDS_CHANGES';
  readonly rationale: string;
  readonly reviewedDiffDigestHex: string;
}

export interface DagRunView {
  readonly excludedModelIds?: readonly string[] | undefined;
  readonly maxMembers?: number | undefined;
  readonly maxSpawnDepth?: number | undefined;
  readonly dagRunId: string;
  readonly workspaceId: string;
  readonly teamId?: string | null | undefined;
  readonly organizationId?: string | null | undefined;
  readonly title: string;
  readonly state: DagRunStateValue;
  readonly executionPlan?: ExecutionPlanKind | undefined;
  readonly staffingPolicy?: StaffingPolicyKind | undefined;
  readonly driverStatus?: DagRunDriverStatus | undefined;
  readonly terminalDisposition?: DagRunTerminalDisposition | null | undefined;
  readonly terminalSummary?: string | null | undefined;
  readonly settlementMode?: DagSettlementMode | null | undefined;
  readonly settlementQuality?: SettlementQualityKind | null | undefined;
  readonly activeEscalation?: DagRunEscalation | null | undefined;
  /** Inspection-authoritative criteria ledger; `[]` when the run has none. */
  readonly acceptanceCriteria?: readonly DagRunAcceptanceCriterion[] | undefined;
  readonly convergenceLoop?: ConvergenceLoopSpec | null | undefined;
  readonly convergenceRounds?: readonly ConvergenceRoundRecord[] | undefined;
  readonly promptReceipts?: readonly EdgeDispatchedPromptReceipt[] | undefined;
  readonly requiredVerifierQuorum: number;
  readonly totalTurnsUsed: number;
  readonly maxTotalTurns: number;
  readonly committedSeenWatermark: number;
  readonly members: readonly DagRunMemberView[];
  readonly events: readonly DagRunEventView[];
  readonly verdicts: readonly DagRunVerdictView[];
  readonly convergedCommitOid: string | null;
  readonly convergedTreeBlake3Hex: string | null;
  readonly convergedDiffDigestHex: string | null;
  readonly settlementId: string | null;
  readonly settledFileCount: number | null;
  readonly outboxSequence: number | null;
  /** Epoch milliseconds when this DAG run was submitted / started. */
  readonly timestampMs?: number | undefined;
  /** Epoch milliseconds when this DAG run settled or was shut down. */
  readonly endedAtMs?: number | undefined;
  readonly favorite?: boolean | undefined;
}

export interface CodeDiffLine {
  readonly kind: 'context' | 'added' | 'removed' | 'hunk';
  readonly text: string;
}

export interface CodeDiffFileView {
  readonly filePath: string;
  readonly changeKind: 'modified' | 'added' | 'deleted';
  readonly addedLines: number;
  readonly deletedLines: number;
  readonly lines: readonly CodeDiffLine[];
}

export interface TechnicalFooterMeta {
  readonly forgeDagRevision: number | null;
  readonly governanceRevision: number | null;
  readonly sseEpoch: number | null;
  readonly sseSequence: number | null;
}
import type {
  ExecutionPlanKind,
  OrchestrationRunState,
  StaffingPolicyKind,
} from '../../../shared/executionContracts';
import type {
  CliExecutionUsageReceipt,
  ConvergenceLoopSpec,
  ConvergenceRoundRecord,
  DagRunAcceptanceCriterion,
  DagRunDriverStatus,
  DagRunTerminalDisposition,
  EdgeDispatchedPromptReceipt,
  ExecutionSnapshotFilterParams,
} from '../../api/types';

