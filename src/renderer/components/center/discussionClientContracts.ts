import type { GatewayClient } from '../../api/gatewayClient';
import type {
  CommitDiscussionAdrRequest,
  CommitDiscussionAdrResponse,
  ConsoleChatLiveEvent,
  ConsoleMediaUploadItemRequest,
  ConsoleMediaUploadResponse,
  CreateDiscussionAdrDraftRequest,
  CreateDiscussionCompactionRequest,
  CreateDiscussionSessionRequest,
  CreateScheduleRequest,
  DiscussionAdrDraftResponse,
  DiscussionAdrReceipt,
  DiscussionAppliedPersonas,
  DiscussionCitationCheckItem,
  DiscussionCompactionItem,
  DiscussionCompactionSource,
  DiscussionConsensusOutcome,
  DiscussionContextPreset,
  DiscussionEpochCompletion,
  DiscussionEpochTerminationReason,
  DiscussionExtensionDecisionRequest,
  DiscussionHarnessRole,
  DiscussionHarnessTemplate,
  DiscussionInterventionDisposition,
  DiscussionInterventionReceipt,
  DiscussionOutcomeAxes,
  DiscussionParticipantFailure,
  DiscussionParticipantSpecInput,
  DiscussionPendingExtension,
  DiscussionPersonaItem,
  DiscussionPersonaListResponse,
  DiscussionPlanHandoffErrorEvent,
  DiscussionPlanHandoffLiveEvent,
  DiscussionPlanHandoffResponse,
  DiscussionPlanHandoffStartedEvent,
  DiscussionPlanHandoffStreamFrame,
  DiscussionPlanHistoryItem,
  DiscussionPlanLaunchRecord,
  DiscussionReferenceScopeInput,
  DiscussionRequestedPersonas,
  DiscussionRole,
  DiscussionRound1Mode,
  DiscussionScheduleHandoffResponse,
  DiscussionSessionResponse,
  DiscussionSourceSnippetResponse,
  DiscussionStepStatus,
  DiscussionStreamFrame,
  ForkDiscussionSessionRequest,
  ModeratorSystemPromptDeleteResponse,
  ModeratorSystemPromptItem,
  ModeratorSystemPromptListResponse,
  PlanDiscussionHandoffRequest,
  ReadDiscussionSourceSnippetRequest,
  ResumeDiscussionSessionRequest,
  ScheduleDiscussionHandoffRequest,
  SchedulesResponse,
  SubmitDiscussionInterventionOptions,
  UpsertModeratorSystemPromptRequest,
  VerifyDiscussionCitationsRequest,
  VerifyDiscussionCitationsResponse,
} from '../../api/types';
import type {
  DiscussionAssistantCount,
  DiscussionAssistantsMap,
  DiscussionDebaterRole,
  DiscussionSeatAssistantConfig,
} from './discussionAssistantConfig';
import type {
  DiscussionEffectsMap,
  DiscussionModelsMap,
  DiscussionSeatProfileIdsMap,
  DiscussionSeatSkillsMap,
} from './discussionRoundtableSeats';

export type {
  CommitDiscussionAdrRequest,
  CommitDiscussionAdrResponse,
  ConsoleChatLiveEvent,
  ConsoleMediaUploadItemRequest,
  ConsoleMediaUploadResponse,
  CreateDiscussionAdrDraftRequest,
  CreateDiscussionCompactionRequest,
  DiscussionAdrDraftResponse,
  DiscussionAdrReceipt,
  DiscussionAppliedPersonas,
  DiscussionAssistantCount,
  DiscussionAssistantsMap,
  DiscussionCitationCheckItem,
  DiscussionCompactionItem,
  DiscussionCompactionSource,
  DiscussionConsensusOutcome,
  DiscussionContextPreset,
  DiscussionDebaterRole,
  DiscussionEffectsMap,
  DiscussionEpochCompletion,
  DiscussionEpochTerminationReason,
  DiscussionExtensionDecisionRequest,
  DiscussionHarnessTemplate,
  DiscussionInterventionDisposition,
  DiscussionInterventionReceipt,
  DiscussionModelsMap,
  DiscussionPendingExtension,
  DiscussionPersonaItem,
  DiscussionPlanHandoffErrorEvent,
  DiscussionPlanHandoffLiveEvent,
  DiscussionPlanHandoffResponse,
  DiscussionPlanHandoffStartedEvent,
  DiscussionPlanHandoffStreamFrame,
  DiscussionPlanHistoryItem,
  DiscussionPlanLaunchRecord,
  DiscussionRequestedPersonas,
  DiscussionRole,
  DiscussionRound1Mode,
  DiscussionScheduleHandoffResponse,
  DiscussionSeatAssistantConfig,
  DiscussionSeatProfileIdsMap,
  DiscussionSeatSkillsMap,
  DiscussionSourceSnippetResponse,
  ForkDiscussionSessionRequest,
  PlanDiscussionHandoffRequest,
  ReadDiscussionSourceSnippetRequest,
  ResumeDiscussionSessionRequest,
  ScheduleDiscussionHandoffRequest,
  VerifyDiscussionCitationsRequest,
  VerifyDiscussionCitationsResponse,
};

export type DiscussionParticipantRole = DiscussionHarnessRole;

export interface DiscussionStepSpec {
  readonly stepIndex: number;
  readonly round: number;
  readonly role: DiscussionParticipantRole;
  readonly shortLabel: string;
  readonly title: string;
  readonly instruction: string;
  readonly opening?: true | undefined;
  readonly blindParallel?: true | undefined;
  readonly convergenceGate?: true | undefined;
  readonly isSteering?: boolean | undefined;
  readonly status?: DiscussionStepStatus | undefined;
}

export interface DiscussionActiveStep {
  readonly stepIndex: number;
  readonly totalSteps: number;
  readonly round: number;
  readonly role: DiscussionParticipantRole;
  readonly participantId?: string | null | undefined;
  readonly participantDisplayName?: string | undefined;
  readonly phaseId?: string | null | undefined;
  readonly shortLabel: string;
  readonly title: string;
  readonly modelId: string;
  readonly modelDisplayName: string;
  readonly effect: string;
}

export interface DiscussionRequest {
  readonly requestId: string;
  readonly goal: string;
  readonly models: DiscussionModelsMap;
  readonly effects?: DiscussionEffectsMap | undefined;
  readonly assistants?: DiscussionAssistantsMap | undefined;
  readonly seatSkills?: DiscussionSeatSkillsMap | undefined;
  readonly round1Mode?: DiscussionRound1Mode | null | undefined;
  readonly participants?: readonly DiscussionParticipantSpecInput[] | undefined;
  readonly moderatorSystemPromptId?: string | null | undefined;
  readonly referenceScope?: DiscussionReferenceScopeInput | null | undefined;
  readonly totalCallBudget?: number | null | undefined;
  readonly maxConcurrency?: number | null | undefined;
  readonly personas?: DiscussionRequestedPersonas | undefined;
  readonly attachedSkills?: readonly string[] | undefined;
  readonly imagePaths?: readonly string[] | undefined;
  readonly workspaceId?: string | null | undefined;
  readonly workspaceName?: string | undefined;
  readonly workspacePath?: string | null | undefined;
  readonly enableWebSearch?: boolean | undefined;
  readonly enableUiMockups?: boolean | undefined;
  readonly contextPreset?: DiscussionContextPreset | undefined;
  readonly presetId?: string | null | undefined;
  readonly maxRounds?: number | undefined;
}

export interface DiscussionReasoningEntry {
  readonly actionKind: ConsoleChatLiveEvent['actionKind'];
  readonly label: string;
  readonly detail: string | null;
}

export interface DiscussionTurn {
  readonly turnSeq?: number | undefined;
  readonly role: DiscussionRole;
  readonly participantId?: string | undefined;
  readonly participantDisplayName?: string | undefined;
  readonly phaseId?: string | null | undefined;
  readonly legacyTriad?: boolean | undefined;
  readonly proseText?: string | null | undefined;
  readonly envelopeValid?: boolean | undefined;
  readonly formatRepaired?: boolean | undefined;
  readonly model: string;
  readonly effect?: string | undefined;
  readonly text: string;
  readonly jobId: string;
  readonly stepIndex?: number | undefined;
  readonly phaseTitle?: string | undefined;
  readonly latencyMs?: number | undefined;
  readonly reasoningSummary?: string | undefined;
  readonly activityLog?: readonly DiscussionReasoningEntry[] | undefined;
  readonly eventCount?: number | undefined;
  readonly isModeratorSteering?: boolean | undefined;
  readonly roundIndex?: number | undefined;
  readonly createdAtMs?: number | undefined;
}

export interface DiscussionResult {
  readonly requestId: string;
  readonly status: 'completed' | 'partial';
  readonly turns: readonly DiscussionTurn[];
  readonly error?: string | undefined;
  readonly stoppedByUser?: boolean | undefined;
  readonly quotaExhaustedRole?: DiscussionParticipantRole | null | undefined;
  readonly pauseReason?: string | null | undefined;
  readonly participantFailures?: readonly DiscussionParticipantFailure[] | undefined;
  readonly outcomeAxes?: DiscussionOutcomeAxes | null | undefined;
}

export interface DiscussionRoomClient {
  readonly fetchHarness: (
    preset?: string | null,
    signal?: AbortSignal,
  ) => Promise<DiscussionHarnessTemplate>;
  readonly createSession: (
    request: CreateDiscussionSessionRequest,
    signal?: AbortSignal,
  ) => Promise<DiscussionSessionResponse>;
  readonly streamSession: (
    sessionId: string,
    onFrame: (frame: DiscussionStreamFrame) => void,
    signal?: AbortSignal,
  ) => Promise<void>;
  readonly submitIntervention: (
    sessionId: string,
    text: string,
    signal?: AbortSignal,
    requestId?: string,
    options?: SubmitDiscussionInterventionOptions,
  ) => Promise<DiscussionSessionResponse>;
  readonly submitExtensionDecision?:
    | ((
        sessionId: string,
        request: DiscussionExtensionDecisionRequest,
        signal?: AbortSignal,
      ) => Promise<DiscussionSessionResponse>)
    | undefined;
  readonly stopSession: (
    sessionId: string,
    signal?: AbortSignal,
  ) => Promise<DiscussionSessionResponse>;
  readonly getSession: (
    sessionId: string,
    signal?: AbortSignal,
  ) => Promise<DiscussionSessionResponse>;
  readonly listPersonas?: ((signal?: AbortSignal) => Promise<DiscussionPersonaListResponse>) | undefined;
  readonly listModeratorPrompts?:
    | ((signal?: AbortSignal) => Promise<ModeratorSystemPromptListResponse>)
    | undefined;
  readonly upsertModeratorPrompt?:
    | ((
        request: UpsertModeratorSystemPromptRequest,
        signal?: AbortSignal,
      ) => Promise<ModeratorSystemPromptItem>)
    | undefined;
  readonly deleteModeratorPrompt?:
    | ((promptId: string, signal?: AbortSignal) => Promise<ModeratorSystemPromptDeleteResponse>)
    | undefined;
  readonly resumeSession?:
    | ((
        sessionId: string,
        request?: ResumeDiscussionSessionRequest,
        signal?: AbortSignal,
      ) => Promise<DiscussionSessionResponse>)
    | undefined;
  readonly forkSession?:
    | ((
        sessionId: string,
        request: ForkDiscussionSessionRequest,
        signal?: AbortSignal,
      ) => Promise<DiscussionSessionResponse>)
    | undefined;
  readonly planHandoff?:
    | ((
        sessionId: string,
        request?: PlanDiscussionHandoffRequest,
        signal?: AbortSignal,
      ) => Promise<DiscussionPlanHandoffResponse>)
    | undefined;
  readonly streamPlanHandoff?:
    | ((
        sessionId: string,
        request: PlanDiscussionHandoffRequest | undefined,
        onFrame: (frame: DiscussionPlanHandoffStreamFrame) => void,
        signal?: AbortSignal,
      ) => Promise<DiscussionPlanHandoffResponse>)
    | undefined;
  readonly createScheduleHandoff?:
    | ((
        sessionId: string,
        request?: ScheduleDiscussionHandoffRequest,
        signal?: AbortSignal,
      ) => Promise<DiscussionScheduleHandoffResponse>)
    | undefined;
  readonly createSchedule?:
    | ((request: CreateScheduleRequest, signal?: AbortSignal) => Promise<SchedulesResponse>)
    | undefined;
  readonly createAdrDraft?:
    | ((
        sessionId: string,
        request?: CreateDiscussionAdrDraftRequest,
        signal?: AbortSignal,
      ) => Promise<DiscussionAdrDraftResponse>)
    | undefined;
  readonly commitAdr?:
    | ((
        sessionId: string,
        request: CommitDiscussionAdrRequest,
        signal?: AbortSignal,
      ) => Promise<CommitDiscussionAdrResponse>)
    | undefined;
  readonly verifyCitations?:
    | ((
        request: VerifyDiscussionCitationsRequest,
        signal?: AbortSignal,
      ) => Promise<VerifyDiscussionCitationsResponse>)
    | undefined;
  readonly readSourceSnippet?:
    | ((
        request: ReadDiscussionSourceSnippetRequest,
        signal?: AbortSignal,
      ) => Promise<DiscussionSourceSnippetResponse>)
    | undefined;
  readonly createCompaction?:
    | ((
        sessionId: string,
        focusNote?: string | null,
        signal?: AbortSignal,
      ) => Promise<DiscussionSessionResponse>)
    | undefined;
  readonly uploadConsoleMedia?:
    | ((
        images: readonly ConsoleMediaUploadItemRequest[],
        signal?: AbortSignal,
      ) => Promise<ConsoleMediaUploadResponse>)
    | undefined;
}

export type BoundDiscussionRoomClient = {
  readonly [K in keyof DiscussionRoomClient]-?: NonNullable<DiscussionRoomClient[K]>;
};

export function createDiscussionRoomClient(client: GatewayClient): BoundDiscussionRoomClient {
  return {
    fetchHarness: (preset, signal) => client.getDiscussionHarnessTemplate(preset, signal),
    createSession: (request, signal) => client.createDiscussion(request, signal),
    streamSession: (sessionId, onFrame, signal) =>
      client.streamDiscussion(sessionId, onFrame, signal),
    submitIntervention: (sessionId, text, signal, requestId, options) =>
      client.submitDiscussionIntervention(
        sessionId,
        text,
        signal,
        options !== undefined ? { ...options, ...(requestId !== undefined ? { requestId } : {}) } : requestId,
      ),
    submitExtensionDecision: (sessionId, request, signal) =>
      client.submitDiscussionExtensionDecision(sessionId, request, signal),
    stopSession: (sessionId, signal) => client.stopDiscussion(sessionId, signal),
    getSession: (sessionId, signal) => client.getDiscussion(sessionId, signal),
    listPersonas: (signal) => client.listDiscussionPersonas(signal),
    listModeratorPrompts: (signal) => client.listModeratorSystemPrompts(signal),
    upsertModeratorPrompt: (request, signal) =>
      client.upsertModeratorSystemPrompt(request, signal),
    deleteModeratorPrompt: (promptId, signal) =>
      client.deleteModeratorSystemPrompt(promptId, signal),
    resumeSession: (sessionId, request, signal) =>
      client.resumeDiscussionSession(sessionId, request, signal),
    forkSession: (sessionId, request, signal) =>
      client.forkDiscussionSession(sessionId, request, signal),
    planHandoff: (sessionId, request, signal) =>
      client.planDiscussionHandoff(sessionId, request, signal),
    streamPlanHandoff: (sessionId, request, onFrame, signal) =>
      client.streamDiscussionPlanHandoff(sessionId, request ?? {}, onFrame, signal),
    createScheduleHandoff: (sessionId, request, signal) =>
      client.createScheduleHandoff(sessionId, request, signal),
    createSchedule: (request, signal) => client.createSchedule(request, signal),
    createAdrDraft: (sessionId, request, signal) =>
      client.createDiscussionAdrDraft(sessionId, request, signal),
    commitAdr: (sessionId, request, signal) =>
      client.commitDiscussionAdr(sessionId, request, signal),
    verifyCitations: (request, signal) => client.verifyDiscussionCitations(request, signal),
    readSourceSnippet: (request, signal) => client.readDiscussionSourceSnippet(request, signal),
    createCompaction: (sessionId, focusNote, signal) =>
      client.createDiscussionCompaction(
        sessionId,
        focusNote !== undefined ? { focusNote } : {},
        signal,
      ),
    uploadConsoleMedia: (images, signal) => client.uploadConsoleMedia(images, signal),
  };
}
