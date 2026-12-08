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
  DiscussionActiveStepRecord,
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
  DiscussionRound1Mode,
  DiscussionScheduleHandoffResponse,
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
  ScheduleDiscussionHandoffRequest,
  SchedulesResponse,
  SubmitDiscussionInterventionOptions,
  UpsertModeratorSystemPromptRequest,
  VerifyDiscussionCitationsRequest,
  VerifyDiscussionCitationsResponse,
} from '../../api/types';
import {
  canonicalizeBenchmarkModelId,
  getModelCatalogSnapshot,
  migrateRetiredBenchmarkModelId,
  type BenchmarkModelSpec,
} from '../../config/modelCatalog';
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

import {
  getActiveExtraDebaterRoles,
  resolveSeatEffectFromMap,
  resolveSeatModelFromMap,
  type DiscussionEffectsMap,
  type DiscussionModelsMap,
  type DiscussionSeatProfileIdsMap,
  type DiscussionSeatSkillsMap,
} from './discussionRoundtableSeats';

export type {
  DiscussionEffectsMap,
  DiscussionModelsMap,
  DiscussionRound1Mode,
  DiscussionSeatProfileIdsMap,
  DiscussionSeatSkillsMap,
};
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
  DiscussionContextPreset,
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
  DiscussionScheduleHandoffResponse,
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
    ...(typeof client.createScheduleHandoff === 'function'
      ? {
          createScheduleHandoff: (sessionId, request, signal) =>
            client.createScheduleHandoff(sessionId, request, signal),
        }
      : {}),
    ...(typeof client.createSchedule === 'function'
      ? {
          createSchedule: (request, signal) => client.createSchedule(request, signal),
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
  const catalog = getModelCatalogSnapshot();
  const canonicalModelId = migrateRetiredBenchmarkModelId(seat.modelId, seat.provider, catalog);
  const canonicalSeatId = migrateRetiredBenchmarkModelId(seat.id, seat.provider, catalog);
  const matched =
    catalog.models.find(
      (item) =>
        item.provider === seat.provider &&
        (item.id === canonicalModelId || item.id === canonicalSeatId),
    ) ??
    catalog.models.find((item) => item.id === canonicalModelId || item.id === canonicalSeatId) ??
    null;
  if (matched !== null) {
    return matched;
  }
  const fallback = catalog.models[0] ?? catalog.defaultModel;
  return {
    ...fallback,
    id: canonicalModelId,
    provider: seat.provider,
    displayName: seat.label ?? seat.id,
    effects: [seat.effect],
    defaultEffect: seat.effect,
  };
}

function normalizeWireSeatSkills(skills: readonly string[] | undefined): readonly string[] {
  if (skills === undefined || skills.length === 0) {
    return [];
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of skills) {
    const cleaned = raw.trim().replace(/^[$\\/]+/, '');
    if (cleaned.length > 0 && !seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  }
  return out;
}

function toWireSeat(
  role: DiscussionParticipantRole,
  model: BenchmarkModelSpec,
  requestedEffect: string | undefined,
  assistantConfig: DiscussionSeatAssistantConfig | undefined,
  seatSkills: readonly string[] | undefined,
): DiscussionSeatSpec {
  const canonicalId = canonicalizeBenchmarkModelId(model.id);
  const assistantWire = toWireSeatAssistantFields(role, assistantConfig);
  const normalizedSkills = normalizeWireSeatSkills(seatSkills);
  return {
    id: canonicalId,
    label: model.displayName,
    provider: model.provider,
    modelId: canonicalId,
    effect: clampModelEffect(model, requestedEffect ?? model.defaultEffect),
    ...(normalizedSkills.length > 0 ? { attachedSkills: normalizedSkills } : {}),
    assistantCount: assistantWire.assistantCount,
    assistant: assistantWire.assistant,
  };
}

export function toWireDiscussionModels(
  models: DiscussionModelsMap,
  effects?: DiscussionEffectsMap,
  assistants?: DiscussionAssistantsMap,
  seatSkills?: DiscussionSeatSkillsMap,
): DiscussionModelsSpec {
  const extraSeats: {
    c?: DiscussionSeatSpec;
    d?: DiscussionSeatSpec;
    e?: DiscussionSeatSpec;
  } = {};
  for (const role of getActiveExtraDebaterRoles(models)) {
    const seatModel = models[role];
    if (seatModel !== undefined) {
      extraSeats[role] = toWireSeat(
        role,
        seatModel,
        effects?.[role],
        assistants?.[role],
        seatSkills?.[role],
      );
    }
  }
  return {
    a: toWireSeat('a', models.a, effects?.a, assistants?.a, seatSkills?.a),
    moderator: toWireSeat(
      'moderator',
      models.moderator,
      effects?.moderator,
      undefined,
      seatSkills?.moderator,
    ),
    b: toWireSeat('b', models.b, effects?.b, assistants?.b, seatSkills?.b),
    ...extraSeats,
  };
}

function trimOptionalToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : null;
}

function buildOptionalTriadCreateFields(
  request: DiscussionRequest,
): Pick<
  CreateDiscussionSessionRequest,
  | 'round1Mode'
  | 'moderatorSystemPromptId'
  | 'referenceScope'
  | 'personas'
  | 'contextPreset'
  | 'imagePaths'
> {
  const out: {
    round1Mode?: CreateDiscussionSessionRequest['round1Mode'];
    moderatorSystemPromptId?: CreateDiscussionSessionRequest['moderatorSystemPromptId'];
    referenceScope?: CreateDiscussionSessionRequest['referenceScope'];
    personas?: CreateDiscussionSessionRequest['personas'];
    contextPreset?: CreateDiscussionSessionRequest['contextPreset'];
    imagePaths?: CreateDiscussionSessionRequest['imagePaths'];
  } = {};
  if (request.models.c !== undefined && request.round1Mode !== undefined) {
    out.round1Mode = request.round1Mode;
  }
  if (request.moderatorSystemPromptId !== undefined) out.moderatorSystemPromptId = request.moderatorSystemPromptId;
  if (request.referenceScope !== undefined) out.referenceScope = request.referenceScope;
  if (request.personas !== undefined) out.personas = request.personas;
  if (request.contextPreset !== undefined) out.contextPreset = request.contextPreset;
  if (request.imagePaths !== undefined && request.imagePaths.length > 0) out.imagePaths = request.imagePaths;
  return out;
}

export function toCreateDiscussionSessionRequest(
  request: DiscussionRequest,
): CreateDiscussionSessionRequest {
  return {
    requestId: trimOptionalToNull(request.requestId),
    goal: request.goal,
    presetId: trimOptionalToNull(request.presetId),
    maxRounds: request.maxRounds ?? null,
    models: toWireDiscussionModels(
      request.models,
      request.effects,
      request.assistants,
      request.seatSkills,
    ),
    ...buildOptionalTriadCreateFields(request),
    enableWebSearch: request.enableWebSearch ?? true,
    enableUiMockups: request.enableUiMockups ?? false,
    attachedSkills: request.attachedSkills ?? [],
    workspaceId: trimOptionalToNull(request.workspaceId),
    workspaceName: trimOptionalToNull(request.workspaceName),
    workspacePath: trimOptionalToNull(request.workspacePath),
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

export function sessionModelsToRecord(models: DiscussionModelsSpec): DiscussionModelsMap {
  return {
    a: resolveSeatModel(models.a),
    moderator: resolveSeatModel(models.moderator),
    b: resolveSeatModel(models.b),
    ...(models.c != null ? { c: resolveSeatModel(models.c) } : {}),
    ...(models.d != null ? { d: resolveSeatModel(models.d) } : {}),
    ...(models.e != null ? { e: resolveSeatModel(models.e) } : {}),
  };
}

export function sessionEffectsToRecord(models: DiscussionModelsSpec): DiscussionEffectsMap {
  return {
    a: models.a.effect,
    moderator: models.moderator.effect,
    b: models.b.effect,
    ...(models.c != null ? { c: models.c.effect } : {}),
    ...(models.d != null ? { d: models.d.effect } : {}),
    ...(models.e != null ? { e: models.e.effect } : {}),
  };
}

export function sessionSeatSkillsToRecord(models: DiscussionModelsSpec): DiscussionSeatSkillsMap {
  return {
    ...(models.moderator.attachedSkills !== undefined
      ? { moderator: models.moderator.attachedSkills }
      : {}),
    ...(models.a.attachedSkills !== undefined ? { a: models.a.attachedSkills } : {}),
    ...(models.b.attachedSkills !== undefined ? { b: models.b.attachedSkills } : {}),
    ...(models.c?.attachedSkills !== undefined ? { c: models.c.attachedSkills } : {}),
    ...(models.d?.attachedSkills !== undefined ? { d: models.d.attachedSkills } : {}),
    ...(models.e?.attachedSkills !== undefined ? { e: models.e.attachedSkills } : {}),
  };
}

export function sessionToRequest(session: DiscussionSessionResponse): DiscussionRequest {
  const seatSkills = sessionSeatSkillsToRecord(session.models);
  const hasSeatSkills = Object.keys(seatSkills).length > 0;
  return {
    requestId: session.requestId,
    goal: session.goal,
    models: sessionModelsToRecord(session.models),
    effects: sessionEffectsToRecord(session.models),
    assistants: sessionAssistantsToRecord(session.models),
    ...(hasSeatSkills ? { seatSkills } : {}),
    ...(session.round1Mode !== undefined && session.round1Mode !== null
      ? { round1Mode: session.round1Mode }
      : {}),
    attachedSkills: session.attachedSkills,
    workspaceId: session.workspaceId,
    ...(session.workspaceName !== null ? { workspaceName: session.workspaceName } : {}),
    workspacePath: session.workspacePath,
    enableWebSearch: session.enableWebSearch,
    enableUiMockups: session.enableUiMockups ?? false,
    contextPreset: session.contextPreset ?? 'standard',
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
  const seat = session.models[record.role] ?? session.models.a;
  const specSeat =
    record.participantId !== undefined && record.participantId !== null
      ? (session.spec?.participants.find((p) => p.participantId === record.participantId) ?? null)
      : null;
  const catalog = getModelCatalogSnapshot();
  const catalogModel = resolveSeatModel(seat);
  const resolvedModelId = specSeat?.modelId ?? seat.modelId;
  const matchedCatalog =
    catalog.modelsById.get(migrateRetiredBenchmarkModelId(resolvedModelId, undefined, catalog)) ??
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
        : (participantSpec?.effect ??
          clampModelEffect(
            resolveSeatModelFromMap(models, turn.role),
            resolveSeatEffectFromMap(models, effects, turn.role),
          ));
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
