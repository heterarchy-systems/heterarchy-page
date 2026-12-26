import type {
  CreateDiscussionSessionRequest,
  DiscussionHarnessTemplate,
  DiscussionModelsSpec,
  DiscussionSeatSpec,
  DiscussionSessionResponse,
  DiscussionStepRecord,
} from '../../api/types';
import {
  canonicalizeBenchmarkModelId,
  getModelCatalogSnapshot,
  migrateRetiredBenchmarkModelId,
  type BenchmarkModelSpec,
} from '../../config/modelCatalog';
import {
  sessionAssistantsToRecord,
  toWireSeatAssistantFields,
  type DiscussionAssistantsMap,
  type DiscussionSeatAssistantConfig,
} from './discussionAssistantConfig';
import type {
  DiscussionParticipantRole,
  DiscussionRequest,
  DiscussionStepSpec,
} from './discussionClientContracts';
import {
  getActiveExtraDebaterRoles,
  type DiscussionEffectsMap,
  type DiscussionModelsMap,
  type DiscussionSeatSkillsMap,
} from './discussionRoundtableSeats';
import { clampModelEffect } from './orchestrationPromptBuilders';

export function resolveSeatModel(seat: DiscussionSeatSpec): BenchmarkModelSpec {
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
  if (fallback !== null) {
    return {
      ...fallback,
      id: canonicalModelId,
      provider: seat.provider,
      displayName: seat.label ?? seat.id,
      effects: [seat.effect],
      defaultEffect: seat.effect,
    };
  }
  return {
    id: canonicalModelId,
    provider: seat.provider,
    displayName: seat.label ?? seat.id,
    effects: [seat.effect],
    defaultEffect: seat.effect,
    supportsFastMode: false,
    strengthLabel: '',
    roleAffinity: {
      COORDINATOR: 0,
      RESEARCHER: 0,
      LEADER_CANDIDATE: 0,
      WORKER: 0,
      REVIEWER: 0,
      VERIFIER: 0,
      SYNTHESIZER: 0,
    },
    recommendedEffects: {
      COORDINATOR: seat.effect,
      RESEARCHER: seat.effect,
      LEADER_CANDIDATE: seat.effect,
      WORKER: seat.effect,
      REVIEWER: seat.effect,
      VERIFIER: seat.effect,
      SYNTHESIZER: seat.effect,
    },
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
    enableWebSearch: request.enableWebSearch ?? false,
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
