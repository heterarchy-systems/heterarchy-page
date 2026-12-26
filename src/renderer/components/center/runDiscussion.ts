import type {
  ConsoleChatLiveEvent,
  DiscussionActiveStepRecord,
  DiscussionSessionResponse,
} from '../../api/types';
import {
  getModelCatalogSnapshot,
  migrateRetiredBenchmarkModelId,
} from '../../config/modelCatalog';
import {
  createDefaultDiscussionAssistants,
  isBackstageAssistantEventLabel,
  sessionAssistantsToRecord,
} from './discussionAssistantConfig';
import {
  createDiscussionRoomClient,
  type BoundDiscussionRoomClient,
  type CommitDiscussionAdrRequest,
  type CommitDiscussionAdrResponse,
  type ConsoleMediaUploadItemRequest,
  type ConsoleMediaUploadResponse,
  type CreateDiscussionAdrDraftRequest,
  type CreateDiscussionCompactionRequest,
  type DiscussionActiveStep,
  type DiscussionAdrDraftResponse,
  type DiscussionAdrReceipt,
  type DiscussionAppliedPersonas,
  type DiscussionAssistantCount,
  type DiscussionAssistantsMap,
  type DiscussionCitationCheckItem,
  type DiscussionCompactionItem,
  type DiscussionCompactionSource,
  type DiscussionConsensusOutcome,
  type DiscussionContextPreset,
  type DiscussionDebaterRole,
  type DiscussionEffectsMap,
  type DiscussionEpochCompletion,
  type DiscussionEpochTerminationReason,
  type DiscussionExtensionDecisionRequest,
  type DiscussionHarnessTemplate,
  type DiscussionInterventionDisposition,
  type DiscussionInterventionReceipt,
  type DiscussionModelsMap,
  type DiscussionParticipantRole,
  type DiscussionPendingExtension,
  type DiscussionPersonaItem,
  type DiscussionPlanHandoffErrorEvent,
  type DiscussionPlanHandoffLiveEvent,
  type DiscussionPlanHandoffResponse,
  type DiscussionPlanHandoffStartedEvent,
  type DiscussionPlanHandoffStreamFrame,
  type DiscussionPlanHistoryItem,
  type DiscussionPlanLaunchRecord,
  type DiscussionReasoningEntry,
  type DiscussionRequest,
  type DiscussionRequestedPersonas,
  type DiscussionResult,
  type DiscussionRole,
  type DiscussionRoomClient,
  type DiscussionRound1Mode,
  type DiscussionScheduleHandoffResponse,
  type DiscussionSeatAssistantConfig,
  type DiscussionSeatProfileIdsMap,
  type DiscussionSeatSkillsMap,
  type DiscussionSourceSnippetResponse,
  type DiscussionStepSpec,
  type DiscussionTurn,
  type ForkDiscussionSessionRequest,
  type PlanDiscussionHandoffRequest,
  type ReadDiscussionSourceSnippetRequest,
  type ResumeDiscussionSessionRequest,
  type ScheduleDiscussionHandoffRequest,
  type VerifyDiscussionCitationsRequest,
  type VerifyDiscussionCitationsResponse,
} from './discussionClientContracts';
import {
  resolveSeatEffectFromMap,
  resolveSeatModelFromMap,
} from './discussionRoundtableSeats';
import {
  harnessStepsToStepSpecs,
  resolveSeatModel,
  sessionEffectsToRecord,
  sessionModelsToRecord,
  sessionSeatSkillsToRecord,
  sessionToRequest,
  sessionToStepSpecs,
  toCreateDiscussionSessionRequest,
  toWireDiscussionModels,
} from './discussionWireMappers';
import { clampModelEffect } from './orchestrationPromptBuilders';

export {
  createDefaultDiscussionAssistants,
  createDiscussionRoomClient,
  harnessStepsToStepSpecs,
  sessionAssistantsToRecord,
  sessionEffectsToRecord,
  sessionModelsToRecord,
  sessionSeatSkillsToRecord,
  sessionToRequest,
  sessionToStepSpecs,
  toCreateDiscussionSessionRequest,
  toWireDiscussionModels,
};

export type {
  BoundDiscussionRoomClient,
  CommitDiscussionAdrRequest,
  CommitDiscussionAdrResponse,
  ConsoleChatLiveEvent,
  ConsoleMediaUploadItemRequest,
  ConsoleMediaUploadResponse,
  CreateDiscussionAdrDraftRequest,
  CreateDiscussionCompactionRequest,
  DiscussionActiveStep,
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
  DiscussionParticipantRole,
  DiscussionPendingExtension,
  DiscussionPersonaItem,
  DiscussionPlanHandoffErrorEvent,
  DiscussionPlanHandoffLiveEvent,
  DiscussionPlanHandoffResponse,
  DiscussionPlanHandoffStartedEvent,
  DiscussionPlanHandoffStreamFrame,
  DiscussionPlanHistoryItem,
  DiscussionPlanLaunchRecord,
  DiscussionReasoningEntry,
  DiscussionRequest,
  DiscussionRequestedPersonas,
  DiscussionResult,
  DiscussionRole,
  DiscussionRoomClient,
  DiscussionRound1Mode,
  DiscussionScheduleHandoffResponse,
  DiscussionSeatAssistantConfig,
  DiscussionSeatProfileIdsMap,
  DiscussionSeatSkillsMap,
  DiscussionSourceSnippetResponse,
  DiscussionStepSpec,
  DiscussionTurn,
  ForkDiscussionSessionRequest,
  PlanDiscussionHandoffRequest,
  ReadDiscussionSourceSnippetRequest,
  ResumeDiscussionSessionRequest,
  ScheduleDiscussionHandoffRequest,
  VerifyDiscussionCitationsRequest,
  VerifyDiscussionCitationsResponse,
};

function findSpecSeatForActiveStep(
  record: DiscussionActiveStepRecord,
  session: DiscussionSessionResponse,
) {
  const pid = record.participantId;
  if (pid === undefined || pid === null) {
    return null;
  }
  const participants = session.spec?.participants;
  if (participants === undefined) {
    return null;
  }
  return participants.find((p) => p.participantId === pid) ?? null;
}

function resolveSeatCatalogDisplayName(
  modelId: string,
  seat: DiscussionSessionResponse['models'][DiscussionParticipantRole],
  specModelId: string | null,
): string {
  if (modelId === 'unknown') {
    return seat?.label ?? 'unknown';
  }
  const catalog = getModelCatalogSnapshot();
  const catalogModel = seat !== undefined && seat !== null ? resolveSeatModel(seat) : undefined;
  const migrated = migrateRetiredBenchmarkModelId(modelId, undefined, catalog);
  const matchedCatalog = catalog.modelsById.get(migrated) ?? catalogModel;
  if (specModelId !== null) {
    return matchedCatalog?.displayName ?? specModelId;
  }
  return seat?.label ?? catalogModel?.displayName ?? modelId;
}

function resolveActiveStepModelMeta(
  record: DiscussionActiveStepRecord,
  session: DiscussionSessionResponse,
): {
  readonly participantDisplayName: string | null;
  readonly modelId: string;
  readonly modelDisplayName: string;
  readonly effect: string;
} {
  const seat = session.models[record.role];
  const specSeat = findSpecSeatForActiveStep(record, session);
  const modelId = specSeat?.modelId ?? seat?.modelId ?? 'unknown';
  const modelDisplayName = resolveSeatCatalogDisplayName(
    modelId,
    seat,
    specSeat !== null ? specSeat.modelId : null,
  );
  return {
    participantDisplayName: specSeat !== null ? specSeat.displayName : null,
    modelId,
    modelDisplayName,
    effect: specSeat?.effect ?? seat?.effect ?? 'unknown',
  };
}

function mapActiveStepRecord(
  record: DiscussionActiveStepRecord,
  session: DiscussionSessionResponse,
): DiscussionActiveStep {
  const meta = resolveActiveStepModelMeta(record, session);
  return {
    stepIndex: record.stepIndex,
    totalSteps: session.steps.length,
    round: record.round,
    role: record.role,
    ...(record.participantId !== undefined ? { participantId: record.participantId } : {}),
    ...(meta.participantDisplayName !== null
      ? { participantDisplayName: meta.participantDisplayName }
      : {}),
    ...(record.phaseId !== undefined ? { phaseId: record.phaseId } : {}),
    shortLabel: record.label,
    title: record.title,
    modelId: meta.modelId,
    modelDisplayName: meta.modelDisplayName,
    effect: meta.effect,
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
