import type { WorkspaceId } from '../../../shared/ids';
import type {
  CliExecutionUsageReceipt,
  ConvergenceLoopSpec,
  ConvergenceRoundRecord,
  DagRunEscalation,
  DagRunEvent,
  DagRunState,
  DagSettlementMode,
  EdgeDispatchedPromptReceipt,
  ExecutionSnapshotFilterParams,
  SettlementQualityKind,
  StructuredHandoffPacket,
} from '../../api/types';
import type { DagRunRoleKindValue } from '../types/uiModels';

export type WorkbenchLayoutMode = 'stack' | 'split';
export type WorkbenchInspectorTab = 'deliverable' | 'activity' | 'prompt' | 'handoff';
export type WorkbenchPromptMode = 'brief' | 'diff' | 'raw';
export type WorkbenchNodeStatusTone = 'success' | 'active' | 'warning' | 'error' | 'muted';

export type WorkbenchRoleBucket =
  | 'RESEARCHER'
  | 'COORDINATOR'
  | 'WORKER'
  | 'REVIEWER'
  | 'VERIFIER'
  | 'SYNTHESIZER';

export type WorkbenchStageKind = 'prep' | 'execute' | 'verify' | 'synthesize';

export interface WorkbenchDiffLine {
  readonly kind: 'same' | 'added' | 'removed';
  readonly text: string;
}

export interface WorkbenchPromptItem {
  readonly id: string;
  readonly seq: number | null;
  readonly roundOrdinal: number;
  readonly attemptOrdinal: number;
  readonly fromNodeId: string | null;
  readonly fromLabel: string;
  readonly isFeedback: boolean;
  readonly sha256: string | null;
  readonly verifiedReceipt: boolean;
  readonly needsFetch: boolean;
  readonly summary: string;
  readonly briefText: string;
  readonly cliFullText: string;
  readonly structuredPacket: StructuredHandoffPacket | null;
  readonly diffLines: readonly WorkbenchDiffLine[] | null;
}

export interface WorkbenchHandoffItem {
  readonly id: string;
  readonly seq: number | null;
  readonly roundOrdinal: number;
  readonly toNodeId: string | null;
  readonly toHandle: string;
  readonly kind: 'handoff' | 'feedback' | 'sync' | 'settle';
  readonly sha256: string | null;
  readonly summary: string;
  readonly fullPromptText: string;
  readonly verifiedReceipt: boolean;
}

export interface WorkbenchVerdictBanner {
  readonly outcome: 'ACCEPTED' | 'REJECTED' | 'NEEDS_CHANGES';
  readonly reviewedDiffDigestHex: string;
  readonly rationale: string;
}

export type WorkbenchSilentCheckKey =
  | 'dag.workbench.silentCheckSnapshot'
  | 'dag.workbench.silentCheckWorkspace'
  | 'dag.workbench.silentCheckZeroDiff'
  | 'dag.workbench.silentCheckWatermark'
  | 'dag.workbench.silentCheckNoDelta';

export type WorkbenchStatusKey =
  | 'dag.workbench.statusDispatched'
  | 'dag.workbench.statusResearched'
  | 'dag.workbench.statusReported'
  | 'dag.workbench.statusChecked'
  | 'dag.workbench.statusAudited'
  | 'dag.workbench.statusVerified'
  | 'dag.workbench.statusAccepted'
  | 'dag.workbench.statusRejected'
  | 'dag.workbench.statusSynthesized'
  | 'dag.workbench.statusRunning'
  | 'dag.workbench.statusQueued'
  | 'dag.workbench.statusWaiting'
  | 'dag.workbench.statusStopped'
  | 'dag.workbench.statusFailed';

export interface WorkbenchSilentCheck {
  readonly key: WorkbenchSilentCheckKey;
  readonly params?: Readonly<Record<string, string | number>> | undefined;
}

export interface WorkbenchNodeModel {
  readonly nodeId: string;
  readonly memberId: string | null;
  readonly handle: string;
  readonly roleBucket: WorkbenchRoleBucket;
  readonly rawRoleKind: DagRunRoleKindValue;
  readonly stageKind: WorkbenchStageKind;
  readonly subtitle: string;
  readonly engine: string | null;
  readonly model: string | null;
  readonly reasoning: string | null;
  readonly modelLabel: string;
  readonly workspaceMode: string;
  readonly statusTone: WorkbenchNodeStatusTone;
  readonly statusKey: WorkbenchStatusKey;
  readonly completed: boolean;
  readonly turnsUsed: number;
  readonly durationMs: number | null;
  readonly workspaceId?: WorkspaceId | null | undefined;
  readonly snapshotId: string | null;
  readonly snapshotFilter?: Omit<ExecutionSnapshotFilterParams, 'fromOffset'> | null | undefined;
  readonly deliverableKind: 'markdown' | 'receipt';
  readonly deliverableMd: string;
  readonly verdictBanner: WorkbenchVerdictBanner | null;
  readonly silentChecks: readonly WorkbenchSilentCheck[];
  readonly usageReceipt: CliExecutionUsageReceipt | null;
  readonly writeFiles: readonly string[];
  readonly acceptance: readonly string[];
  readonly receivedPrompts: readonly WorkbenchPromptItem[];
  readonly outgoingHandoffs: readonly WorkbenchHandoffItem[];
}

export interface WorkbenchEdgeModel {
  readonly id: string;
  readonly seq: number | null;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly kind: 'handoff' | 'feedback' | 'sync';
  readonly roundOrdinal: number;
  readonly attemptOrdinal: number;
  readonly receipt: EdgeDispatchedPromptReceipt | null;
}

export interface WorkbenchRunLevelAlert {
  readonly seq: number;
  readonly authorName: string;
  readonly body: string;
  readonly createdAtMs: number;
}

export interface WorkbenchStageColumn {
  readonly stageKind: WorkbenchStageKind;
  readonly stageNumber: number;
  readonly nodes: readonly WorkbenchNodeModel[];
  readonly quorumMet: number;
  readonly quorumRequired: number;
}

export interface WorkbenchModel {
  readonly isBlueprint: boolean;
  readonly runId: string;
  readonly workspaceId: string;
  readonly title: string;
  readonly state: DagRunState;
  readonly completedCount: number;
  readonly totalNodes: number;
  readonly totalTurnsUsed: number;
  readonly maxTotalTurns: number;
  readonly durationMs: number | null;
  readonly baselineCommitOid: string | null;
  readonly baselineTreeBlake3Hex: string | null;
  readonly convergedCommitOid: string | null;
  readonly convergedTreeBlake3Hex: string | null;
  readonly convergedDiffDigestHex: string | null;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
  readonly hasLoopChrome: boolean;
  readonly loopSpec: ConvergenceLoopSpec | null;
  readonly rounds: readonly ConvergenceRoundRecord[];
  readonly isEscalated: boolean;
  readonly activeEscalation: DagRunEscalation | null;
  readonly settlementMode: DagSettlementMode | null;
  readonly settlementQuality: SettlementQualityKind | null;
  readonly runLevelAlerts: readonly WorkbenchRunLevelAlert[];
  readonly hasFeedbackEdge: boolean;
  readonly stages: readonly WorkbenchStageColumn[];
  readonly nodes: readonly WorkbenchNodeModel[];
  readonly edges: readonly WorkbenchEdgeModel[];
  readonly fallbackEvents: readonly DagRunEvent[];
}
