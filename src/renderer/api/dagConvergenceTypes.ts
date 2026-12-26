/**
 * Strict wire contracts for Wave 2A/U3 Bounded Convergence Loop (`G4`),
 * clickable `#seq` Edge Prompt Receipts, Discussion DAG Blueprint Drafts (`G1`),
 * and `R4` CLI Execution Usage Receipts.
 *
 * Every field bound to historical/optional server endpoints gracefully defaults
 * or omits cleanly when absent on legacy DAG runs.
 */

import type { DagRunId, Sha256Hex, WorkspaceId } from '../../shared/ids';
import type { CliEngine, ComposerSlotRole } from './types/primitives';

export type DagRunTaskLane =
  | 'deep_architecture'
  | 'visual_ui'
  | 'quick_fix'
  | 'security_audit'
  | 'research_synthesis';

export type DagRunReviewerVerdict = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SKIPPED';

export type DagRunVerifierOutcome =
  | 'PENDING'
  | 'SKIPPED_FAST_FAIL'
  | 'PASSED'
  | 'FAILED'
  | 'UNOBSERVED';

export type DagRunCircuitTrippedKind =
  | 'NONE'
  | 'MAX_ROUNDS_EXCEEDED'
  | 'OSCILLATION_DETECTED'
  | 'SPIN_DETECTED'
  | 'BUDGET_EXHAUSTED';

/** Exact token/cache/tool/cost telemetry observed from CLI runner streams (R4). */
export interface CliExecutionUsageReceipt {
  readonly observedModelId: string | null;
  readonly inputTokens: number | null;
  readonly cachedInputTokens: number | null;
  readonly outputTokens: number | null;
  readonly reasoningTokens: number | null;
  readonly toolCallCount: number;
  readonly totalCostUsd: number | null;
}

export interface ConvergenceLoopSpec {
  readonly maxRounds: number;
  readonly requireReviewerGate: boolean;
}

export interface ConvergenceRoundRecord {
  readonly roundOrdinal: number;
  readonly workerAttempt: number;
  readonly reviewerVerdict: DagRunReviewerVerdict | null;
  readonly verifierOutcome: DagRunVerifierOutcome | null;
  readonly circuitTrippedKind: DagRunCircuitTrippedKind | null;
  readonly candidateTreeBlake3Hex: string | null;
  readonly diffDigestHex: string | null;
  readonly verifierSkipped: boolean;
  readonly rejectionSummary: string | null;
}

export interface StructuredHandoffAcceptanceItem {
  readonly id: string;
  readonly text: string;
}

export interface StructuredHandoffPacket {
  readonly writeFiles: readonly string[];
  readonly acceptanceCriteria: readonly StructuredHandoffAcceptanceItem[];
  readonly rejectionFeedback: readonly string[];
  readonly contextPackIds: readonly string[];
}

export interface EdgeDispatchedPromptReceipt {
  readonly eventSeq: number;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly senderTurnSummary: string;
  readonly structuredHandoffPacket: StructuredHandoffPacket;
  readonly assembledCliPrompt: string;
  readonly dispatchedPromptSha256: Sha256Hex;
  readonly roundOrdinal: number;
  readonly attemptOrdinal: number;
}

export interface ConsoleDagRunConvergenceResponse {
  readonly workspaceId: WorkspaceId;
  readonly dagRunId: DagRunId;
  readonly convergenceLoop: ConvergenceLoopSpec | null;
  readonly rounds: readonly ConvergenceRoundRecord[];
  readonly promptReceipts: readonly EdgeDispatchedPromptReceipt[];
}

export type DagBlueprintSliceRole = ComposerSlotRole | 'HELPER';

export interface DagBlueprintSlice {
  readonly sliceId: string;
  readonly title: string;
  readonly waveIndex: number;
  readonly role: DagBlueprintSliceRole;
  readonly objective: string;
  readonly writeFiles: readonly string[];
  readonly nodeAcceptanceCriteria: readonly StructuredHandoffAcceptanceItem[];
}

export interface DagBlueprintRecommendedSlot {
  readonly role: ComposerSlotRole;
  readonly rosterName: string | null;
  readonly provider: CliEngine | 'auto';
  readonly modelId: string;
  readonly effect: string;
  readonly objective: string | null;
  readonly allowSubagents: boolean;
  readonly writeFiles: readonly string[] | null;
}

export interface DagBlueprintHandoff {
  readonly slices: readonly DagBlueprintSlice[];
  readonly nodeAcceptanceCriteria: Readonly<
    Record<string, readonly StructuredHandoffAcceptanceItem[]>
  >;
  readonly recommendedRoster: readonly DagBlueprintRecommendedSlot[];
  readonly taskLane: DagRunTaskLane | null;
  readonly convergenceLoop: ConvergenceLoopSpec;
}

/** Sidebar blueprint draft derived from Discussion plan handoffs with `dagBlueprint`. */
export interface DagBlueprintDraftItem {
  readonly id: string;
  readonly sessionId: string;
  readonly planId: string | null;
  readonly title: string;
  readonly promptText: string;
  readonly blueprint: DagBlueprintHandoff | null;
  readonly generatedAtMs: number;
  readonly launchedRunId: string | null;
}
