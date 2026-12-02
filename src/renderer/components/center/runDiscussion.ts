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
  DiscussionActiveStepRecord,
  DiscussionAdrDraftResponse,
  DiscussionAdrReceipt,
  DiscussionAppliedPersonas,
  DiscussionCitationCheckItem,
  DiscussionCompactionItem,
  DiscussionCompactionSource,
  DiscussionConsensusOutcome,
  DiscussionEpochCompletion,
  DiscussionEpochTerminationReason,
  DiscussionExtensionDecisionRequest,
  DiscussionHarnessRole,
  DiscussionHarnessTemplate,
  DiscussionInterventionDisposition,
  DiscussionInterventionReceipt,
  DiscussionModelsSpec,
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
  DiscussionSeatSpec,
  DiscussionSessionResponse,
  DiscussionSourceSnippetResponse,
  DiscussionStepRecord,
  DiscussionStepStatus,
  DiscussionStreamFrame,
  ForkDiscussionSessionRequest,
  ModeratorSystemPromptDeleteResponse,
  ModeratorSystemPromptItem,
  ModeratorSystemPromptListResponse,
  PlanDiscussionHandoffRequest,
  ReadDiscussionSourceSnippetRequest,
  ResumeDiscussionSessionRequest,
  SubmitDiscussionInterventionOptions,
  UpsertModeratorSystemPromptRequest,
  VerifyDiscussionCitationsRequest,
  VerifyDiscussionCitationsResponse,
} from '../../api/types';
import {
  BENCHMARK_MODELS,
  canonicalizeBenchmarkModelId,
  migrateRetiredBenchmarkModelId,
  type BenchmarkModelSpec,
} from '../../config/modelCatalog';
import { i18n } from '../../i18n';
import { clampModelEffect } from './orchestrationPromptBuilders';
import {
  createDefaultDiscussionAssistants,
  isBackstageAssistantEventLabel,
  sessionAssistantsToRecord,
  toWireSeatAssistantFields,
  type DiscussionAssistantCount,
  type DiscussionAssistantsMap,
  type DiscussionDebaterRole,
  type DiscussionSeatAssistantConfig,
} from './discussionAssistantConfig';

export { createDefaultDiscussionAssistants, sessionAssistantsToRecord };
export type {
  DiscussionAssistantCount,
  DiscussionAssistantsMap,
  DiscussionDebaterRole,
  DiscussionSeatAssistantConfig,
};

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
  DiscussionCitationCheckItem,
  DiscussionCompactionItem,
  DiscussionCompactionSource,
  DiscussionConsensusOutcome,
  DiscussionEpochCompletion,
  DiscussionEpochTerminationReason,
  DiscussionExtensionDecisionRequest,
  DiscussionHarnessTemplate,
  DiscussionInterventionDisposition,
  DiscussionInterventionReceipt,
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
  DiscussionSourceSnippetResponse,
  ForkDiscussionSessionRequest,
  PlanDiscussionHandoffRequest,
  ReadDiscussionSourceSnippetRequest,
  ResumeDiscussionSessionRequest,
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
  readonly models: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>;
  readonly effects?: Readonly<Record<DiscussionParticipantRole, string>> | undefined;
  readonly assistants?: DiscussionAssistantsMap | undefined;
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
  readonly getSession?:
    | ((sessionId: string, signal?: AbortSignal) => Promise<DiscussionSessionResponse>)
    | undefined;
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

export function createDiscussionRoomClient(client: GatewayClient): DiscussionRoomClient {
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
    ...(typeof client.submitDiscussionExtensionDecision === 'function'
      ? {
          submitExtensionDecision: (sessionId, request, signal) =>
            client.submitDiscussionExtensionDecision(sessionId, request, signal),
        }
      : {}),
    stopSession: (sessionId, signal) => client.stopDiscussion(sessionId, signal),
    ...(typeof client.getDiscussion === 'function'
      ? { getSession: (sessionId, signal) => client.getDiscussion(sessionId, signal) }
      : {}),
    listPersonas: (signal) => client.listDiscussionPersonas(signal),
    ...(typeof client.listModeratorSystemPrompts === 'function'
      ? { listModeratorPrompts: (signal) => client.listModeratorSystemPrompts(signal) }
      : {}),
    ...(typeof client.upsertModeratorSystemPrompt === 'function'
      ? {
          upsertModeratorPrompt: (request, signal) =>
            client.upsertModeratorSystemPrompt(request, signal),
        }
      : {}),
    ...(typeof client.deleteModeratorSystemPrompt === 'function'
      ? {
          deleteModeratorPrompt: (promptId, signal) =>
            client.deleteModeratorSystemPrompt(promptId, signal),
        }
      : {}),
    resumeSession: (sessionId, request, signal) =>
      client.resumeDiscussionSession(sessionId, request, signal),
    forkSession: (sessionId, request, signal) =>
      client.forkDiscussionSession(sessionId, request, signal),
    planHandoff: (sessionId, request, signal) =>
      client.planDiscussionHandoff(sessionId, request, signal),
    ...(typeof client.streamDiscussionPlanHandoff === 'function'
      ? {
          streamPlanHandoff: (sessionId, request, onFrame, signal) =>
            client.streamDiscussionPlanHandoff(sessionId, request ?? {}, onFrame, signal),
        }
      : {}),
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
    ...(typeof client.uploadConsoleMedia === 'function'
      ? {
          uploadConsoleMedia: (images, signal) => client.uploadConsoleMedia(images, signal),
        }
      : {}),
  };
}

function resolveSeatModel(seat: DiscussionSeatSpec): BenchmarkModelSpec {
  const canonicalModelId = migrateRetiredBenchmarkModelId(seat.modelId, seat.provider);
  const canonicalSeatId = migrateRetiredBenchmarkModelId(seat.id, seat.provider);
  const matched =
    BENCHMARK_MODELS.find(
      (item) =>
        item.provider === seat.provider &&
        (item.id === canonicalModelId || item.id === canonicalSeatId),
    ) ??
    BENCHMARK_MODELS.find((item) => item.id === canonicalModelId || item.id === canonicalSeatId) ??
    null;
  if (matched !== null) {
    return matched;
  }
  const fallback = BENCHMARK_MODELS[0];
  if (fallback === undefined) {
    throw new Error('BENCHMARK_MODELS cannot be empty');
  }
  return {
    ...fallback,
    id: canonicalModelId,
    provider: seat.provider,
    displayName: seat.label ?? seat.id,
    effects: [seat.effect],
    defaultEffect: seat.effect,
  };
}

function toWireSeat(
  role: DiscussionParticipantRole,
  model: BenchmarkModelSpec,
  requestedEffect: string | undefined,
  assistantConfig: DiscussionSeatAssistantConfig | undefined,
): DiscussionSeatSpec {
  const canonicalId = canonicalizeBenchmarkModelId(model.id);
  const assistantWire = toWireSeatAssistantFields(role, assistantConfig);
  return {
    id: canonicalId,
    label: model.displayName,
    provider: model.provider,
    modelId: canonicalId,
    effect: clampModelEffect(model, requestedEffect ?? model.defaultEffect),
    assistantCount: assistantWire.assistantCount,
    assistant: assistantWire.assistant,
  };
}

export function toWireDiscussionModels(
  models: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>,
  effects?: Readonly<Record<DiscussionParticipantRole, string>>,
  assistants?: DiscussionAssistantsMap,
): DiscussionModelsSpec {
  return {
    a: toWireSeat('a', models.a, effects?.a, assistants?.a),
    moderator: toWireSeat('moderator', models.moderator, effects?.moderator, undefined),
    b: toWireSeat('b', models.b, effects?.b, assistants?.b),
  };
}

function buildOptionalMultipartyCreateFields(
  request: DiscussionRequest,
): Pick<
  CreateDiscussionSessionRequest,
  'participants' | 'moderatorSystemPromptId' | 'referenceScope' | 'totalCallBudget' | 'maxConcurrency' | 'personas'
> {
  const out: {
    participants?: CreateDiscussionSessionRequest['participants'];
    moderatorSystemPromptId?: CreateDiscussionSessionRequest['moderatorSystemPromptId'];
    referenceScope?: CreateDiscussionSessionRequest['referenceScope'];
    totalCallBudget?: CreateDiscussionSessionRequest['totalCallBudget'];
    maxConcurrency?: CreateDiscussionSessionRequest['maxConcurrency'];
    personas?: CreateDiscussionSessionRequest['personas'];
  } = {};
  if (request.participants !== undefined) out.participants = request.participants;
  if (request.moderatorSystemPromptId !== undefined) out.moderatorSystemPromptId = request.moderatorSystemPromptId;
  if (request.referenceScope !== undefined) out.referenceScope = request.referenceScope;
  if (request.totalCallBudget !== undefined) out.totalCallBudget = request.totalCallBudget;
  if (request.maxConcurrency !== undefined) out.maxConcurrency = request.maxConcurrency;
  if (request.personas !== undefined) out.personas = request.personas;
  return out;
}

export function toCreateDiscussionSessionRequest(
  request: DiscussionRequest,
): CreateDiscussionSessionRequest {
  const trimmedName = request.workspaceName?.trim() ?? '';
  const trimmedPath = request.workspacePath?.trim() ?? '';
  const trimmedWorkspaceId = request.workspaceId?.trim() ?? '';
  const trimmedPreset = request.presetId?.trim() ?? '';
  return {
    requestId: request.requestId.trim().length > 0 ? request.requestId.trim() : null,
    goal: request.goal,
    presetId: trimmedPreset.length > 0 ? trimmedPreset : null,
    maxRounds: request.maxRounds ?? null,
    models: toWireDiscussionModels(request.models, request.effects, request.assistants),
    ...buildOptionalMultipartyCreateFields(request),
    enableWebSearch: request.enableWebSearch ?? true,
    attachedSkills: request.attachedSkills ?? [],
    ...(request.imagePaths !== undefined && request.imagePaths.length > 0
      ? { imagePaths: request.imagePaths }
      : {}),
    workspaceId: trimmedWorkspaceId.length > 0 ? trimmedWorkspaceId : null,
    workspaceName: trimmedName.length > 0 ? trimmedName : null,
    workspacePath: trimmedPath.length > 0 ? trimmedPath : null,
  };
}

export function harnessStepsToStepSpecs(
  harness: DiscussionHarnessTemplate,
): readonly DiscussionStepSpec[] {
  return harness.initialSteps.map((step) => ({
    stepIndex: step.stepIndex,
    round: step.round,
    role: step.role,
    shortLabel: step.shortLabel,
    title: step.title,
    instruction: step.instruction,
    ...(step.opening ? { opening: true as const } : {}),
    ...(step.blindParallel ? { blindParallel: true as const } : {}),
    ...(step.convergenceGate ? { convergenceGate: true as const } : {}),
  }));
}

export function sessionModelsToRecord(
  models: DiscussionModelsSpec,
): Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>> {
  return {
    a: resolveSeatModel(models.a),
    moderator: resolveSeatModel(models.moderator),
    b: resolveSeatModel(models.b),
  };
}

export function sessionEffectsToRecord(
  models: DiscussionModelsSpec,
): Readonly<Record<DiscussionParticipantRole, string>> {
  return {
    a: models.a.effect,
    moderator: models.moderator.effect,
    b: models.b.effect,
  };
}

export function sessionToRequest(session: DiscussionSessionResponse): DiscussionRequest {
  return {
    requestId: session.requestId,
    goal: session.goal,
    models: sessionModelsToRecord(session.models),
    effects: sessionEffectsToRecord(session.models),
    assistants: sessionAssistantsToRecord(session.models),
    attachedSkills: session.attachedSkills,
    workspaceId: session.workspaceId,
    ...(session.workspaceName !== null ? { workspaceName: session.workspaceName } : {}),
    workspacePath: session.workspacePath,
    enableWebSearch: session.enableWebSearch,
    presetId: session.presetId,
    maxRounds: session.maxRounds,
  };
}

export function sessionToStepSpecs(
  steps: readonly DiscussionStepRecord[],
): readonly DiscussionStepSpec[] {
  return steps.map((step) => ({
    stepIndex: step.stepIndex,
    round: step.round,
    role: step.role,
    shortLabel: step.shortLabel,
    title: step.title,
    instruction: step.instruction,
    ...(step.opening ? { opening: true as const } : {}),
    ...(step.blindParallel ? { blindParallel: true as const } : {}),
    ...(step.convergenceGate ? { convergenceGate: true as const } : {}),
    isSteering: step.isSteering,
    status: step.status,
  }));
}

function mapActiveStepRecord(
  record: DiscussionActiveStepRecord,
  session: DiscussionSessionResponse,
): DiscussionActiveStep {
  const seat = session.models[record.role];
  const specSeat =
    record.participantId !== undefined && record.participantId !== null
      ? (session.spec?.participants.find((p) => p.participantId === record.participantId) ?? null)
      : null;
  const catalogModel = resolveSeatModel(seat);
  const resolvedModelId = specSeat?.modelId ?? seat.modelId;
  const matchedCatalog =
    BENCHMARK_MODELS.find((item) => item.id === migrateRetiredBenchmarkModelId(resolvedModelId)) ??
    catalogModel;
  return {
    stepIndex: record.stepIndex,
    totalSteps: session.steps.length,
    round: record.round,
    role: record.role,
    ...(record.participantId !== undefined ? { participantId: record.participantId } : {}),
    ...(specSeat !== null ? { participantDisplayName: specSeat.displayName } : {}),
    ...(record.phaseId !== undefined ? { phaseId: record.phaseId } : {}),
    shortLabel: record.label,
    title: record.title,
    modelId: resolvedModelId,
    modelDisplayName:
      specSeat !== null ? matchedCatalog.displayName : (seat.label ?? catalogModel.displayName),
    effect: specSeat?.effect ?? seat.effect,
  };
}

export function sessionToActiveSteps(
  session: DiscussionSessionResponse,
): readonly DiscussionActiveStep[] {
  if (session.activeSteps !== undefined && session.activeSteps.length > 0) {
    return session.activeSteps.map((record) => mapActiveStepRecord(record, session));
  }
  if (session.activeStep !== null) {
    return [mapActiveStepRecord(session.activeStep, session)];
  }
  return [];
}

export function sessionToActiveStep(
  session: DiscussionSessionResponse,
): DiscussionActiveStep | null {
  return sessionToActiveSteps(session)[0] ?? null;
}

export function collectLiveActivities(
  events: readonly ConsoleChatLiveEvent[],
): readonly DiscussionReasoningEntry[] {
  const entries: DiscussionReasoningEntry[] = [];
  for (const event of events) {
    if (
      (event.actionKind === 'lifecycle' || event.actionKind === 'writing') &&
      !isBackstageAssistantEventLabel(event.actionLabel)
    ) {
      continue;
    }
    const detail = event.detail?.trim() ?? null;
    const duplicate = entries.some(
      (item) =>
        item.actionKind === event.actionKind &&
        item.label === event.actionLabel &&
        item.detail === detail,
    );
    if (!duplicate) {
      entries.push({
        actionKind: event.actionKind,
        label: event.actionLabel,
        detail,
      });
    }
  }
  return entries;
}

function buildTurnAttributionOverlay(
  attribution: NonNullable<DiscussionSessionResponse['turnAttributions']>[number] | undefined,
  participantSpec: NonNullable<DiscussionSessionResponse['spec']>['participants'][number] | undefined,
): Pick<
  DiscussionTurn,
  'participantId' | 'participantDisplayName' | 'phaseId' | 'legacyTriad' | 'proseText' | 'envelopeValid' | 'formatRepaired'
> {
  if (attribution === undefined) {
    return {};
  }
  const normalizedPid = attribution.participantId.trim();
  return {
    ...(normalizedPid.length > 0 ? { participantId: normalizedPid } : {}),
    ...(normalizedPid.length > 0 && participantSpec !== undefined
      ? { participantDisplayName: participantSpec.displayName }
      : {}),
    phaseId: attribution.phaseId,
    legacyTriad: attribution.legacyTriad,
    proseText: attribution.proseText,
    envelopeValid: attribution.envelopeValid,
    formatRepaired: attribution.formatRepaired,
  };
}

function resolveTurnDisplayText(
  rawText: string,
  proseText: string | null | undefined,
): string {
  return proseText !== undefined && proseText !== null && proseText.trim().length > 0
    ? proseText
    : rawText;
}

function buildTurnOptionalTelemetry(
  turn: DiscussionSessionResponse['turns'][number],
  resolvedStepIndex: number | undefined,
  resolvedPhaseTitle: string | undefined,
  activities: readonly DiscussionReasoningEntry[] | undefined,
): Partial<DiscussionTurn> {
  const out: {
    stepIndex?: number;
    phaseTitle?: string;
    latencyMs?: number;
    reasoningSummary?: string;
    activityLog?: readonly DiscussionReasoningEntry[];
    eventCount?: number;
    isModeratorSteering?: boolean;
  } = {};
  if (resolvedStepIndex !== undefined) out.stepIndex = resolvedStepIndex;
  if (resolvedPhaseTitle !== undefined) out.phaseTitle = resolvedPhaseTitle;
  if (turn.latencyMs != null) out.latencyMs = turn.latencyMs;
  if (turn.reasoningSummary !== null && turn.reasoningSummary.trim().length > 0) {
    out.reasoningSummary = turn.reasoningSummary;
  }
  if (activities !== undefined && activities.length > 0) out.activityLog = activities;
  if (turn.events.length > 0) out.eventCount = turn.events.length;
  if (turn.role === 'moderator' && turn.isSteering) out.isModeratorSteering = true;
  return out;
}

export function sessionToTurns(
  session: DiscussionSessionResponse,
  stepActivitiesByJobId?: ReadonlyMap<string, readonly DiscussionReasoningEntry[]>,
): readonly DiscussionTurn[] {
  const models = sessionModelsToRecord(session.models);
  const effects = sessionEffectsToRecord(session.models);
  const attributionByTurnSeq = new Map(
    (session.turnAttributions ?? []).map((item) => [item.turnSeq, item]),
  );
  const participantById = new Map(
    (session.spec?.participants ?? []).map((item) => [item.participantId, item]),
  );
  const matchedStepIndices = new Set<number>();
  let participantTurnCursor = 0;

  return session.turns.map((turn) => {
    let resolvedStepIndex: number | undefined;
    let resolvedPhaseTitle = turn.stepLabel ?? undefined;
    if (turn.role !== 'human') {
      const matchedStep =
        session.steps.find(
          (step) =>
            !matchedStepIndices.has(step.stepIndex) &&
            step.role === turn.role &&
            step.round === turn.roundIndex &&
            (turn.stepLabel === null || step.shortLabel === turn.stepLabel),
        ) ?? session.steps[participantTurnCursor];
      if (matchedStep !== undefined) {
        matchedStepIndices.add(matchedStep.stepIndex);
        resolvedStepIndex = matchedStep.stepIndex;
        resolvedPhaseTitle = matchedStep.title;
      } else {
        resolvedStepIndex = participantTurnCursor;
      }
      participantTurnCursor += 1;
    }

    const attribution = attributionByTurnSeq.get(turn.turnSeq);
    const participantSpec =
      attribution !== undefined ? participantById.get(attribution.participantId) : undefined;
    const seatEffect =
      turn.role === 'human'
        ? undefined
        : (participantSpec?.effect ?? clampModelEffect(models[turn.role], effects[turn.role]));
    const activities = stepActivitiesByJobId?.get(turn.jobId);

    return {
      turnSeq: turn.turnSeq,
      role: turn.role,
      ...buildTurnAttributionOverlay(attribution, participantSpec),
      model: turn.model,
      ...(seatEffect !== undefined ? { effect: seatEffect } : {}),
      text: resolveTurnDisplayText(turn.text, attribution?.proseText),
      jobId: turn.jobId,
      ...(turn.roundIndex >= 1 ? { roundIndex: turn.roundIndex } : {}),
      ...(turn.createdAtMs > 0 ? { createdAtMs: turn.createdAtMs } : {}),
      ...buildTurnOptionalTelemetry(turn, resolvedStepIndex, resolvedPhaseTitle, activities),
    };
  });
}

export function sessionToResult(
  session: DiscussionSessionResponse,
  turns: readonly DiscussionTurn[] = sessionToTurns(session),
): DiscussionResult | null {
  if (session.status === 'running') {
    return null;
  }
  return {
    requestId: session.requestId,
    status: session.status === 'completed' ? 'completed' : 'partial',
    turns,
    ...(session.stoppedByUser ? { stoppedByUser: true } : {}),
    ...(session.unavailableMessage !== null ? { error: session.unavailableMessage } : {}),
    ...(session.quotaExhaustedRole !== undefined && session.quotaExhaustedRole !== null
      ? { quotaExhaustedRole: session.quotaExhaustedRole }
      : {}),
    ...(session.pauseReason !== undefined ? { pauseReason: session.pauseReason } : {}),
    ...(session.participantFailures !== undefined
      ? { participantFailures: session.participantFailures }
      : {}),
    ...(session.outcomeAxes !== undefined ? { outcomeAxes: session.outcomeAxes } : {}),
  };
}

export const DISCUSSION_PROMPT_BUDGET_CHARS = 160_000;
export const DISCUSSION_PROMPT_BUDGET_BYTES = 200 * 1024;

/** Used only to estimate prompt size; never rendered, so it stays out of the UI dictionaries. */
const COMPACTION_ROLE_LABEL: Readonly<Record<DiscussionRole, string>> = {
  a: '참가자 A',
  moderator: '중재자',
  b: '참가자 B',
  human: '사용자 직접 개입',
};

const COMPACTION_ENCODER = new TextEncoder();

function utf8ByteLength(text: string): number {
  return COMPACTION_ENCODER.encode(text).length;
}

function summarizeCompactionExcerpt(rawText: string, maxChars = 140): string {
  const cleaned = rawText
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`~>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length === 0) {
    return i18n.t('discussionRoom.compaction.excerptPending');
  }
  if (cleaned.length <= maxChars) {
    return cleaned;
  }
  return `${cleaned.slice(0, maxChars).trimEnd()}…`;
}

interface TurnPromptEntry {
  readonly seq: number;
  readonly isAnchor: boolean;
  readonly chars: number;
  readonly bytes: number;
}

function measurePromptCompactionMetrics(
  goal: string,
  turns: readonly DiscussionTurn[],
): {
  readonly promptChars: number;
  readonly promptBytes: number;
  readonly anchoredTurnSeqs: readonly number[];
  readonly omittedTurnSeqs: readonly number[];
} {
  const baseOverheadChars = goal.length + 1200;
  const baseOverheadBytes = utf8ByteLength(goal) + 1400;
  const separatorChars = 7;
  const separatorBytes = 7;

  const entries: TurnPromptEntry[] = turns.map((turn, idx) => {
    const seq = turn.turnSeq ?? idx + 1;
    const formatted = `### Turn ${String(seq)} — ${COMPACTION_ROLE_LABEL[turn.role]} (${turn.model})\n${turn.text}`;
    return {
      seq,
      isAnchor: idx === 0 || turn.role === 'moderator' || turn.role === 'human',
      chars: formatted.length,
      bytes: utf8ByteLength(formatted),
    };
  });

  const fitsSelection = (selected: readonly boolean[]): {
    readonly fits: boolean;
    readonly chars: number;
    readonly bytes: number;
  } => {
    let chars = baseOverheadChars;
    let bytes = baseOverheadBytes;
    let selectedCount = 0;
    for (let idx = 0; idx < entries.length; idx += 1) {
      const entry = entries[idx];
      if (entry === undefined || selected[idx] !== true) {
        continue;
      }
      if (selectedCount > 0) {
        chars += separatorChars;
        bytes += separatorBytes;
      }
      chars += entry.chars;
      bytes += entry.bytes;
      selectedCount += 1;
    }
    return {
      fits:
        chars <= DISCUSSION_PROMPT_BUDGET_CHARS && bytes <= DISCUSSION_PROMPT_BUDGET_BYTES,
      chars,
      bytes,
    };
  };

  const allSelected = entries.map(() => true);
  const fullTotals = fitsSelection(allSelected);
  if (fullTotals.fits) {
    return {
      promptChars: fullTotals.chars,
      promptBytes: fullTotals.bytes,
      anchoredTurnSeqs: entries.filter((item) => item.isAnchor).map((item) => item.seq),
      omittedTurnSeqs: [],
    };
  }

  const selected = entries.map(() => false);
  if (entries.length > 0) {
    selected[0] = true;
    if (!fitsSelection(selected).fits) {
      selected[0] = false;
    }
  }
  for (let idx = entries.length - 1; idx >= 1; idx -= 1) {
    const entry = entries[idx];
    if (entry?.isAnchor === true) {
      selected[idx] = true;
      if (!fitsSelection(selected).fits) {
        selected[idx] = false;
      }
    }
  }
  for (let idx = entries.length - 1; idx >= 1; idx -= 1) {
    if (selected[idx] !== true) {
      selected[idx] = true;
      if (!fitsSelection(selected).fits) {
        selected[idx] = false;
        break;
      }
    }
  }

  const finalTotals = fitsSelection(selected);
  const anchoredTurnSeqs: number[] = [];
  const omittedTurnSeqs: number[] = [];
  for (let idx = 0; idx < entries.length; idx += 1) {
    const entry = entries[idx];
    if (entry === undefined) {
      continue;
    }
    if (selected[idx] === true && entry.isAnchor) {
      anchoredTurnSeqs.push(entry.seq);
    } else if (selected[idx] !== true) {
      omittedTurnSeqs.push(entry.seq);
    }
  }

  return {
    promptChars: finalTotals.chars,
    promptBytes: finalTotals.bytes,
    anchoredTurnSeqs,
    omittedTurnSeqs,
  };
}

function buildRoundSummaryMarkdown(
  roundTurns: readonly DiscussionTurn[],
  startOffset: number,
): string {
  const bullets = roundTurns.map((turn, idx) => {
    const seq = turn.turnSeq ?? startOffset + idx + 1;
    const roleKey = turn.role === 'moderator' && turn.isModeratorSteering === true ? 'moderatorSteering' : turn.role;
    const roleLabel = i18n.t(`discussionRoom.role.${roleKey}`);
    return `- **#${String(seq)} ${roleLabel}** (${turn.model}): ${summarizeCompactionExcerpt(turn.text)}`;
  });
  return [`### ${i18n.t('discussionRoom.compaction.roundSummaryHeading')}`, ...bullets].join('\n');
}

/**
 * Pure client-side fallback generating live per-round compaction summaries & prompt budget metrics
 * while backend compactions are empty or still catching up during active rounds.
 */
export function deriveClientFallbackCompactions(
  goal: string,
  turns: readonly DiscussionTurn[],
): readonly DiscussionCompactionItem[] {
  if (turns.length === 0) {
    return [];
  }

  const items: DiscussionCompactionItem[] = [];
  let roundStartIdx = 0;
  let roundIndex = 1;

  for (let idx = 0; idx < turns.length; idx += 1) {
    const turn = turns[idx];
    if (turn === undefined || turn.role !== 'moderator') {
      continue;
    }
    const roundTurns = turns.slice(roundStartIdx, idx + 1);
    const prefixTurns = turns.slice(0, idx + 1);
    const upToTurnSeq = turn.turnSeq ?? idx + 1;
    const metrics = measurePromptCompactionMetrics(goal, prefixTurns);
    items.push({
      compactionId: `client-auto-r${String(roundIndex)}-t${String(upToTurnSeq)}`,
      roundIndex,
      upToTurnSeq,
      source: 'auto',
      headline: summarizeCompactionExcerpt(turn.text, 68),
      summaryMarkdown: buildRoundSummaryMarkdown(roundTurns, roundStartIdx),
      promptChars: metrics.promptChars,
      promptBytes: metrics.promptBytes,
      budgetChars: DISCUSSION_PROMPT_BUDGET_CHARS,
      budgetBytes: DISCUSSION_PROMPT_BUDGET_BYTES,
      anchoredTurnSeqs: metrics.anchoredTurnSeqs,
      omittedTurnSeqs: metrics.omittedTurnSeqs,
      createdAtMs: 0,
    });
    roundStartIdx = idx + 1;
    roundIndex += 1;
  }

  if (roundStartIdx < turns.length) {
    const trailingTurns = turns.slice(roundStartIdx);
    const lastTurn = turns[turns.length - 1];
    const upToTurnSeq = lastTurn?.turnSeq ?? turns.length;
    const metrics = measurePromptCompactionMetrics(goal, turns);
    const firstTrailing = trailingTurns[0];
    const roundInProgress = i18n.t('discussionRoom.compaction.roundInProgress', { round: String(roundIndex) });
    items.push({
      compactionId: `client-auto-r${String(roundIndex)}-t${String(upToTurnSeq)}`,
      roundIndex,
      upToTurnSeq,
      source: 'auto',
      headline:
        firstTrailing !== undefined
          ? `${roundInProgress} · ${summarizeCompactionExcerpt(firstTrailing.text, 52)}`
          : roundInProgress,
      summaryMarkdown: buildRoundSummaryMarkdown(trailingTurns, roundStartIdx),
      promptChars: metrics.promptChars,
      promptBytes: metrics.promptBytes,
      budgetChars: DISCUSSION_PROMPT_BUDGET_CHARS,
      budgetBytes: DISCUSSION_PROMPT_BUDGET_BYTES,
      anchoredTurnSeqs: metrics.anchoredTurnSeqs,
      omittedTurnSeqs: metrics.omittedTurnSeqs,
      createdAtMs: 0,
    });
  }

  return items;
}
