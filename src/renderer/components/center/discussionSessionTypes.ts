import type {
  DiscussionAdrReceipt,
  DiscussionAppliedPersonas,
  DiscussionCompactionItem,
  DiscussionContextPreset,
  DiscussionEpochCompletion,
  DiscussionInterventionReceipt,
  DiscussionMultipartySessionFields,
  DiscussionOrigin,
  DiscussionPendingExtension,
  DiscussionPlanHistoryItem,
} from '../../api/types';
import type { DiscussionAssistantsMap } from './discussionAssistantConfig';
import type { DiscussionEffectsMap, DiscussionModelsMap } from './discussionRoundtableSeats';
import type {
  DiscussionActiveStep,
  DiscussionParticipantRole,
  DiscussionResult,
  DiscussionStepSpec,
  DiscussionTurn,
} from './runDiscussion';

/** Leaf type module breaking type-only Cycle #4 around DiscussionRoom, DiscussionArenaView, and DiscussionRightPane. */
export type DiscussionRightTabId = 'issues' | 'compaction' | 'artifacts';

export interface DiscussionCitationPreviewParams {
  readonly targetLabel: string;
  readonly relativePath: string;
  readonly startLine: number | null;
  readonly endLine: number | null;
}

export interface DiscussionSessionSnapshot extends DiscussionMultipartySessionFields {
  readonly sessionId: string;
  readonly requestId?: string | undefined;
  readonly workspaceId: string | null;
  readonly workspaceName: string | null;
  readonly workspacePath: string | null;
  readonly title: string;
  readonly goal: string;
  readonly presetId?: string | undefined;
  readonly maxRounds?: number | undefined;
  readonly enableWebSearch?: boolean | undefined;
  readonly enableUiMockups?: boolean | undefined;
  readonly contextPreset?: DiscussionContextPreset | undefined;
  readonly models: DiscussionModelsMap;
  readonly effects: DiscussionEffectsMap;
  readonly assistants?: DiscussionAssistantsMap | undefined;
  readonly personas?: DiscussionAppliedPersonas | undefined;
  readonly attachedSkillIds: readonly string[];
  readonly steps: readonly DiscussionStepSpec[];
  readonly turns: readonly DiscussionTurn[];
  readonly activeStep?: DiscussionActiveStep | null | undefined;
  readonly activeSteps?: readonly DiscussionActiveStep[] | undefined;
  readonly status: 'running' | 'completed' | 'partial' | 'unavailable';
  readonly result: DiscussionResult | null;
  readonly unavailableMessage: string | null;
  readonly stoppedByUser?: boolean | undefined;
  readonly roundCounter: number;
  readonly parentSessionId?: string | null | undefined;
  readonly forkedFromTurnSeq?: number | null | undefined;
  readonly branchLabel?: string | null | undefined;
  readonly origin?: DiscussionOrigin | null | undefined;
  readonly quotaExhaustedRole?: DiscussionParticipantRole | null | undefined;
  readonly adrReceipt?: DiscussionAdrReceipt | null | undefined;
  readonly compactions?: readonly DiscussionCompactionItem[] | undefined;
  readonly epochCompletions?: readonly DiscussionEpochCompletion[] | undefined;
  readonly latestCompletion?: DiscussionEpochCompletion | null | undefined;
  readonly pendingExtension?: DiscussionPendingExtension | null | undefined;
  readonly lastInterventionReceipt?: DiscussionInterventionReceipt | null | undefined;
  readonly planHistory?: readonly DiscussionPlanHistoryItem[] | undefined;
  readonly favorite?: boolean | undefined;
  readonly startedAtMs?: number | undefined;
  readonly stepStartedAtMs?: number | undefined;
  readonly updatedAtMs: number;
}
