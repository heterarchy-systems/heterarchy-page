import type { ReactNode } from 'react';
import type {
  DiscussionCompactionItem,
  DiscussionContextPreset,
  DiscussionHarnessContextBudgets,
  DiscussionMultipartySessionFields,
  DiscussionOrigin,
  ResumeDiscussionSessionRequest,
  SubmitDiscussionInterventionOptions,
  VerifyDiscussionCitationsRequest,
  VerifyDiscussionCitationsResponse,
} from '../../api/types';
import type { ModelAvailability } from '../../config/modelAvailability';
import type { ConsoleMediaUploader } from '../common/imageAttachments';
import type {
  DiscussionPostConclusionMode,
  DiscussionStepLiveTrace,
} from './DiscussionArenaLiveTraceCard';
import type { DiscussionPlanningProgress } from './DiscussionLivePlanningInspector';
import type { DiscussionAssistantsMap } from './discussionAssistantConfig';
import type { IncompatibleResumeErrorInfo } from './discussionRoomMultipartyHelpers';
import type { DiscussionEffectsMap, DiscussionModelsMap } from './discussionRoundtableSeats';
import type {
  DiscussionCitationPreviewParams,
  DiscussionRightTabId,
  DiscussionSessionSnapshot,
} from './discussionSessionTypes';
import type {
  ConsoleChatLiveEvent,
  DiscussionActiveStep,
  DiscussionAdrReceipt,
  DiscussionAppliedPersonas,
  DiscussionEpochCompletion,
  DiscussionInterventionReceipt,
  DiscussionParticipantRole,
  DiscussionPendingExtension,
  DiscussionResult,
  DiscussionStepSpec,
  DiscussionTurn,
} from './runDiscussion';

export interface DiscussionArenaViewProps {
  readonly sessionId?: string | null | undefined;
  readonly sessionTitle?: string | undefined;
  readonly sessionStatus?: 'running' | 'completed' | 'partial' | 'unavailable' | undefined;
  readonly goal: string;
  readonly maxRounds?: number | undefined;
  readonly activeWorkspaceName: string | null;
  readonly activeWorkspacePath?: string | null | undefined;
  readonly attachedSkillIds: readonly string[];
  readonly models: DiscussionModelsMap;
  readonly effects: DiscussionEffectsMap;
  readonly assistants?: DiscussionAssistantsMap | undefined;
  readonly appliedPersonas?: DiscussionAppliedPersonas | undefined;
  readonly parentSessionId?: string | null | undefined;
  readonly branchLabel?: string | null | undefined;
  readonly origin?: DiscussionOrigin | null | undefined;
  readonly forkedFromTurnSeq?: number | null | undefined;
  readonly quotaExhaustedRole?: DiscussionParticipantRole | null | undefined;
  readonly adrReceipt?: DiscussionAdrReceipt | null | undefined;
  readonly compactions?: readonly DiscussionCompactionItem[] | undefined;
  readonly contextPreset?: DiscussionContextPreset | undefined;
  readonly contextBudgets?: DiscussionHarnessContextBudgets | null | undefined;
  readonly allSessions?: readonly DiscussionSessionSnapshot[] | undefined;
  readonly compactionBusy?: boolean | undefined;
  readonly externalRightTabRequest?:
    | { readonly tab: DiscussionRightTabId; readonly nonce: number }
    | null
    | undefined;
  readonly running: boolean;
  readonly steps: readonly DiscussionStepSpec[];
  readonly activeStep: DiscussionActiveStep | null;
  readonly activeSteps?: readonly DiscussionActiveStep[] | undefined;
  readonly liveEvents: readonly ConsoleChatLiveEvent[];
  readonly liveTracesByStep?: ReadonlyMap<number, DiscussionStepLiveTrace> | undefined;
  readonly turns: readonly DiscussionTurn[];
  readonly conclusion: DiscussionTurn | undefined;
  readonly result: DiscussionResult | null;
  readonly unavailableMessage: string | null;
  readonly stoppedByUser?: boolean | undefined;
  readonly requestId: string;
  readonly totalElapsedLabel: string;
  readonly activeStepElapsedLabel: string;
  readonly queuedInterventionCount: number;
  readonly copyMessage: string;
  readonly canRun: boolean;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly resumeBusy?: boolean | undefined;
  readonly stopBusy?: boolean | undefined;
  readonly stopError?: string | null | undefined;
  readonly planningBusy?: boolean | undefined;
  readonly planningProgress?: DiscussionPlanningProgress | null | undefined;
  readonly adrDraftBusy?: boolean | undefined;
  readonly adrCommitBusy?: boolean | undefined;
  readonly hasPlanDraft?: boolean | undefined;
  readonly hasAdrDraft?: boolean | undefined;
  readonly hasScheduleContent?: boolean | undefined;
  readonly scheduleSaved?: boolean | undefined;
  readonly handoffError?: string | null | undefined;
  readonly postConclusionMode?: DiscussionPostConclusionMode | null | undefined;
  readonly onSelectPostConclusionMode?: ((mode: DiscussionPostConclusionMode) => void) | undefined;
  readonly scrollTargetRequest?: { readonly turnSeq: number; readonly nonce: number } | null | undefined;
  readonly latestCompletion?: DiscussionEpochCompletion | null | undefined;
  readonly pendingExtension?: DiscussionPendingExtension | null | undefined;
  readonly extensionDecisionBusy?: boolean | undefined;
  readonly onSubmitExtensionDecision?:
    | ((approve: boolean, extraRounds?: number) => Promise<void> | void)
    | undefined;
  readonly lastInterventionReceipt?: DiscussionInterventionReceipt | null | undefined;
  readonly handoffSection?: ReactNode;
  readonly memorySection?: ReactNode;
  readonly scheduleSection?: ReactNode;
  readonly onBackToSetup: () => void;
  readonly onStopDiscussion: () => void;
  readonly onRestartDiscussion: () => void;
  readonly onUploadMedia?: ConsoleMediaUploader | undefined;
  readonly onSubmitIntervention: (
    message: string,
    options?: SubmitDiscussionInterventionOptions,
  ) => void;
  readonly onResumeDiscussion?:
    | ((
        models: DiscussionModelsMap,
        effects: DiscussionEffectsMap,
      ) => Promise<void>)
    | undefined;
  readonly multiparty?: DiscussionMultipartySessionFields | undefined;
  readonly onResumeMultiparty?: ((request: ResumeDiscussionSessionRequest) => Promise<void>) | undefined;
  readonly incompatibleResumeError?: IncompatibleResumeErrorInfo | null | undefined;
  readonly forkBusy?: boolean | undefined;
  readonly onForkWithCurrentPromptBundle?: (() => Promise<void>) | undefined;
  readonly onOpenForkModal?: ((upToTurnSeq: number) => void) | undefined;
  readonly onRequestPlanHandoff?: (() => void) | undefined;
  readonly onCancelPlanHandoff?: (() => void) | undefined;
  readonly onRequestAdrDraft?: (() => void) | undefined;
  readonly onRequestScheduleHandoff?: (() => void) | undefined;
  readonly onOpenSourcesSidebar?: (() => void) | undefined;
  readonly onSelectSession?: ((sessionId: string) => void) | undefined;
  readonly onCreateCompaction?:
    | ((sessionId: string, focusNote?: string | null) => Promise<void>)
    | undefined;
  readonly onVerifyCitations?:
    | ((
        request: VerifyDiscussionCitationsRequest,
        signal?: AbortSignal,
      ) => Promise<VerifyDiscussionCitationsResponse>)
    | undefined;
  readonly onOpenCitationPreview?: ((params: DiscussionCitationPreviewParams) => void) | undefined;
}
