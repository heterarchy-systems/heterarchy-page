import { useEffect, useState } from 'react';
import { GatewayHttpError } from '../../api/gatewayErrors';
import type {
  DiscussionAdrReceipt,
  DiscussionAppliedPersonas,
  DiscussionCompactionItem,
  DiscussionEpochCompletion,
  DiscussionInterventionReceipt,
  DiscussionMultipartySessionFields,
  DiscussionPendingExtension,
  DiscussionPersonaItem,
  DiscussionPlanHistoryItem,
  DiscussionReferenceScopeInput,
  DiscussionSessionResponse,
  ForkDiscussionSessionRequest,
  ModeratorSystemPromptItem,
} from '../../api/types';
import {
  pickReplacementUsableModel,
  type ModelAvailability,
} from '../../config/modelAvailability';
import type { BenchmarkModelSpec } from '../../config/modelCatalog';
import { i18n } from '../../i18n';
import type { AgentProfileView } from '../types/uiModels';
import type { DiscussionAssistantsMap } from './discussionAssistantConfig';
import { resolvePersonaDefaultBinding } from './discussionSeatProfileBinding';
import {
  DEFAULT_MAX_CONCURRENCY,
  MAX_DEBATER_COUNT,
  buildUnifiedParticipantsInput,
  createExtraDebaterSeat,
  extractDiscussionMultipartyFields,
  type DiscussionRosterDebaterDraft,
} from './discussionMultipartyConfig';
import {
  toWireDiscussionModels,
  type DiscussionParticipantRole,
  type DiscussionRoomClient,
} from './runDiscussion';

export interface DiscussionSessionV2Meta extends DiscussionMultipartySessionFields {
  readonly appliedPersonas?: DiscussionAppliedPersonas | undefined;
  readonly parentSessionId?: string | null | undefined;
  readonly forkedFromTurnSeq?: number | null | undefined;
  readonly branchLabel?: string | null | undefined;
  readonly quotaExhaustedRole?: DiscussionParticipantRole | null | undefined;
  readonly adrReceipt?: DiscussionAdrReceipt | null | undefined;
  readonly compactions?: readonly DiscussionCompactionItem[] | undefined;
  readonly epochCompletions?: readonly DiscussionEpochCompletion[] | undefined;
  readonly latestCompletion?: DiscussionEpochCompletion | null | undefined;
  readonly pendingExtension?: DiscussionPendingExtension | null | undefined;
  readonly lastInterventionReceipt?: DiscussionInterventionReceipt | null | undefined;
  readonly planHistory?: readonly DiscussionPlanHistoryItem[] | undefined;
}

export interface ActiveSessionMeta extends DiscussionMultipartySessionFields {
  readonly presetId?: string | undefined;
  readonly maxRounds?: number | undefined;
  readonly enableWebSearch?: boolean | undefined;
  readonly personas?: DiscussionAppliedPersonas | undefined;
  readonly parentSessionId?: string | null | undefined;
  readonly forkedFromTurnSeq?: number | null | undefined;
  readonly branchLabel?: string | null | undefined;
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
}

export function extractV2MetaFromResponse(
  session: DiscussionSessionResponse,
): DiscussionSessionV2Meta {
  return {
    ...(session.personas !== undefined ? { appliedPersonas: session.personas } : {}),
    ...(session.parentSessionId !== undefined ? { parentSessionId: session.parentSessionId } : {}),
    ...(session.forkedFromTurnSeq !== undefined
      ? { forkedFromTurnSeq: session.forkedFromTurnSeq }
      : {}),
    ...(session.branchLabel !== undefined ? { branchLabel: session.branchLabel } : {}),
    ...(session.quotaExhaustedRole !== undefined
      ? { quotaExhaustedRole: session.quotaExhaustedRole }
      : {}),
    ...(session.adrReceipt !== undefined ? { adrReceipt: session.adrReceipt } : {}),
    ...(session.compactions !== undefined ? { compactions: session.compactions } : {}),
    ...(session.epochCompletions !== undefined
      ? { epochCompletions: session.epochCompletions }
      : {}),
    ...(session.latestCompletion !== undefined
      ? { latestCompletion: session.latestCompletion }
      : {}),
    ...(session.pendingExtension !== undefined
      ? { pendingExtension: session.pendingExtension }
      : {}),
    ...(session.lastInterventionReceipt !== undefined
      ? { lastInterventionReceipt: session.lastInterventionReceipt }
      : {}),
    ...(session.planHistory !== undefined ? { planHistory: session.planHistory } : {}),
    ...extractDiscussionMultipartyFields(session),
  };
}

export function extractActiveMetaFromResponse(
  session: DiscussionSessionResponse,
): ActiveSessionMeta {
  const v2 = extractV2MetaFromResponse(session);
  return {
    presetId: session.presetId,
    maxRounds: session.maxRounds,
    enableWebSearch: session.enableWebSearch,
    ...(v2.appliedPersonas !== undefined ? { personas: v2.appliedPersonas } : {}),
    ...v2,
    favorite: session.favorite,
    startedAtMs: session.startedAtMs,
    ...(session.stepStartedAtMs !== null ? { stepStartedAtMs: session.stepStartedAtMs } : {}),
  };
}

export function extractV2MetaFromSnapshot(
  session: ActiveSessionMeta,
): DiscussionSessionV2Meta {
  return {
    ...(session.personas !== undefined ? { appliedPersonas: session.personas } : {}),
    ...(session.parentSessionId !== undefined ? { parentSessionId: session.parentSessionId } : {}),
    ...(session.forkedFromTurnSeq !== undefined
      ? { forkedFromTurnSeq: session.forkedFromTurnSeq }
      : {}),
    ...(session.branchLabel !== undefined ? { branchLabel: session.branchLabel } : {}),
    ...(session.quotaExhaustedRole !== undefined
      ? { quotaExhaustedRole: session.quotaExhaustedRole }
      : {}),
    ...(session.adrReceipt !== undefined ? { adrReceipt: session.adrReceipt } : {}),
    ...(session.compactions !== undefined ? { compactions: session.compactions } : {}),
    ...(session.epochCompletions !== undefined
      ? { epochCompletions: session.epochCompletions }
      : {}),
    ...(session.latestCompletion !== undefined
      ? { latestCompletion: session.latestCompletion }
      : {}),
    ...(session.pendingExtension !== undefined
      ? { pendingExtension: session.pendingExtension }
      : {}),
    ...(session.lastInterventionReceipt !== undefined
      ? { lastInterventionReceipt: session.lastInterventionReceipt }
      : {}),
    ...(session.planHistory !== undefined ? { planHistory: session.planHistory } : {}),
    ...extractDiscussionMultipartyFields(session),
  };
}

export function mergeV2MetaForSnapshot(
  stateV2: DiscussionSessionV2Meta | undefined,
  meta: ActiveSessionMeta,
): DiscussionMultipartySessionFields {
  return {
    ...extractDiscussionMultipartyFields(meta),
    ...(stateV2 !== undefined ? extractDiscussionMultipartyFields(stateV2) : {}),
  };
}

export function addNextExtraDebater(
  prev: readonly DiscussionRosterDebaterDraft[],
  personaId: string | null = null,
): readonly DiscussionRosterDebaterDraft[] {
  if (2 + prev.length >= MAX_DEBATER_COUNT) {
    return prev;
  }
  const used = new Set(prev.map((s) => s.participantId));
  let idx = 3;
  while (used.has(`seat-${String(idx)}`) && idx <= MAX_DEBATER_COUNT + 4) {
    idx += 1;
  }
  const created = createExtraDebaterSeat(idx);
  return [...prev, personaId !== null ? { ...created, personaId } : created];
}

export function removeExtraDebaterById(
  prev: readonly DiscussionRosterDebaterDraft[],
  participantId: string,
): readonly DiscussionRosterDebaterDraft[] {
  return prev.filter((item) => item.participantId !== participantId);
}

export function patchExtraDebater(
  prev: readonly DiscussionRosterDebaterDraft[],
  participantId: string,
  patch: Partial<DiscussionRosterDebaterDraft>,
): readonly DiscussionRosterDebaterDraft[] {
  return prev.map((item) => (item.participantId === participantId ? { ...item, ...patch } : item));
}

export function buildPackExtraDebaters(input: {
  readonly extraPersonaIds: readonly string[];
  readonly catalog: readonly DiscussionPersonaItem[];
  readonly profiles?: readonly AgentProfileView[] | undefined;
  readonly availableModels: readonly BenchmarkModelSpec[];
  readonly availabilityMap: ReadonlyMap<string, ModelAvailability>;
  readonly coreUsedModelIds: readonly string[];
}): readonly DiscussionRosterDebaterDraft[] {
  const validExtraIds = input.extraPersonaIds
    .map((id) => id.trim())
    .filter(
      (id, idx, arr) =>
        id.length > 0 &&
        arr.indexOf(id) === idx &&
        input.catalog.some((item) => item.personaId === id),
    )
    .slice(0, Math.max(0, MAX_DEBATER_COUNT - 2));

  let seats: readonly DiscussionRosterDebaterDraft[] = [];
  const usedModelIds = new Set<string>(input.coreUsedModelIds);
  const profiles = input.profiles ?? [];

  for (const personaId of validExtraIds) {
    seats = addNextExtraDebater(seats, personaId);
    const latest = seats.at(-1);
    if (latest === undefined) {
      continue;
    }
    const persona = input.catalog.find((item) => item.personaId === personaId);
    const savedBinding = resolvePersonaDefaultBinding(persona, profiles, input.availabilityMap);
    if (savedBinding !== null) {
      seats = patchExtraDebater(seats, latest.participantId, {
        model: savedBinding.model,
        effect: savedBinding.effect,
        profileId: savedBinding.profileId,
      });
      usedModelIds.add(savedBinding.model.id);
      continue;
    }
    const currentAvail = input.availabilityMap.get(latest.model.id);
    const needsReplacement =
      (currentAvail !== undefined && !currentAvail.usable) || usedModelIds.has(latest.model.id);
    if (needsReplacement) {
      const replacement =
        pickReplacementUsableModel(input.availableModels, input.availabilityMap, usedModelIds) ??
        pickReplacementUsableModel(input.availableModels, input.availabilityMap, new Set<string>());
      if (replacement !== null) {
        seats = patchExtraDebater(seats, latest.participantId, {
          model: replacement,
          effect: replacement.defaultEffect,
          profileId: null,
        });
        usedModelIds.add(replacement.id);
        continue;
      }
    }
    usedModelIds.add(latest.model.id);
  }

  return seats;
}

export function addExtraDebaterWithPersonaBinding(input: {
  readonly prev: readonly DiscussionRosterDebaterDraft[];
  readonly personaId: string | null;
  readonly catalog: readonly DiscussionPersonaItem[];
  readonly profiles: readonly AgentProfileView[];
  readonly availabilityMap: ReadonlyMap<string, ModelAvailability>;
}): readonly DiscussionRosterDebaterDraft[] {
  const next = addNextExtraDebater(input.prev, input.personaId);
  const added = next.at(-1);
  if (input.personaId === null || added === undefined || next.length === input.prev.length) {
    return next;
  }
  const persona = input.catalog.find((item) => item.personaId === input.personaId);
  const binding = resolvePersonaDefaultBinding(persona, input.profiles, input.availabilityMap);
  if (binding === null) {
    return next;
  }
  return patchExtraDebater(next, added.participantId, {
    model: binding.model,
    effect: binding.effect,
    profileId: binding.profileId,
  });
}

export function patchExtraDebaterWithPersonaBinding(input: {
  readonly prev: readonly DiscussionRosterDebaterDraft[];
  readonly participantId: string;
  readonly patch: Partial<DiscussionRosterDebaterDraft>;
  readonly catalog: readonly DiscussionPersonaItem[];
  readonly profiles: readonly AgentProfileView[];
  readonly availabilityMap: ReadonlyMap<string, ModelAvailability>;
}): readonly DiscussionRosterDebaterDraft[] {
  const { patch } = input;
  if (
    patch.personaId === undefined ||
    patch.personaId === null ||
    patch.model !== undefined ||
    patch.profileId !== undefined
  ) {
    return patchExtraDebater(input.prev, input.participantId, patch);
  }
  const persona = input.catalog.find((item) => item.personaId === patch.personaId);
  const binding = resolvePersonaDefaultBinding(persona, input.profiles, input.availabilityMap);
  const enrichedPatch: Partial<DiscussionRosterDebaterDraft> =
    binding !== null
      ? { ...patch, model: binding.model, effect: binding.effect, profileId: binding.profileId }
      : patch;
  return patchExtraDebater(input.prev, input.participantId, enrichedPatch);
}

export function applyCoreSeatBindingPatch(input: {
  readonly models: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>;
  readonly effects: Readonly<Record<DiscussionParticipantRole, string>>;
  readonly profileIds: Readonly<Record<DiscussionParticipantRole, string | null>>;
  readonly bindings: ReturnType<typeof resolveCorePackSeatBindings>;
}): {
  readonly changed: boolean;
  readonly models: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>;
  readonly effects: Readonly<Record<DiscussionParticipantRole, string>>;
  readonly profileIds: Readonly<Record<DiscussionParticipantRole, string | null>>;
} {
  const { bindings } = input;
  if (bindings.a === undefined && bindings.b === undefined && bindings.moderator === undefined) {
    return { changed: false, models: input.models, effects: input.effects, profileIds: input.profileIds };
  }
  return {
    changed: true,
    models: {
      a: bindings.a?.model ?? input.models.a,
      moderator: bindings.moderator?.model ?? input.models.moderator,
      b: bindings.b?.model ?? input.models.b,
    },
    effects: {
      a: bindings.a?.effect ?? input.effects.a,
      moderator: bindings.moderator?.effect ?? input.effects.moderator,
      b: bindings.b?.effect ?? input.effects.b,
    },
    profileIds: {
      a: bindings.a !== undefined ? bindings.a.profileId : input.profileIds.a,
      moderator:
        bindings.moderator !== undefined ? bindings.moderator.profileId : input.profileIds.moderator,
      b: bindings.b !== undefined ? bindings.b.profileId : input.profileIds.b,
    },
  };
}

export function resolveCorePackSeatBindings(input: {
  readonly triad: DiscussionPersonaItem;
  readonly catalog: readonly DiscussionPersonaItem[];
  readonly profiles: readonly AgentProfileView[];
  readonly availabilityMap: ReadonlyMap<string, ModelAvailability>;
}): Readonly<
  Partial<
    Record<
      DiscussionParticipantRole,
      {
        readonly model: BenchmarkModelSpec;
        readonly effect: string;
        readonly profileId: string | null;
      }
    >
  >
> {
  const seats = input.triad.seats;
  if (seats === null) {
    return {};
  }
  const out: Partial<
    Record<
      DiscussionParticipantRole,
      {
        readonly model: BenchmarkModelSpec;
        readonly effect: string;
        readonly profileId: string | null;
      }
    >
  > = {};
  const entries: readonly (readonly [DiscussionParticipantRole, string])[] = [
    ['a', seats.a],
    ['moderator', seats.moderator],
    ['b', seats.b],
  ];
  for (const [role, personaId] of entries) {
    const persona = input.catalog.find((item) => item.personaId === personaId);
    const binding = resolvePersonaDefaultBinding(persona, input.profiles, input.availabilityMap);
    if (binding !== null) {
      out[role] = binding;
    }
  }
  return out;
}

export function buildCreateMultipartyRequestFields(input: {
  readonly models: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>;
  readonly effects: Readonly<Record<DiscussionParticipantRole, string>>;
  readonly assistants: DiscussionAssistantsMap;
  readonly seatPersonaIds: Readonly<Record<DiscussionParticipantRole, string | null>>;
  readonly moderatorSystemPromptId: string;
  readonly moderatorSkills: readonly string[];
  readonly seatASkills?: readonly string[] | undefined;
  readonly seatBSkills?: readonly string[] | undefined;
  readonly extraDebaters: readonly DiscussionRosterDebaterDraft[];
  readonly totalCallBudgetOverride: number | null;
  readonly workspaceId: string | null;
  readonly workspaceName: string | null;
  readonly workspacePath: string | null;
}): {
  readonly participants: ReturnType<typeof buildUnifiedParticipantsInput>;
  readonly moderatorSystemPromptId: string;
  readonly referenceScope: DiscussionReferenceScopeInput | null;
  readonly totalCallBudget?: number;
  readonly maxConcurrency: number;
} {
  const hasWorkspace = input.workspacePath !== null && input.workspacePath.trim().length > 0;
  const referenceScope: DiscussionReferenceScopeInput | null = hasWorkspace
    ? {
        workspaceId: input.workspaceId,
        workspaceName: input.workspaceName,
        workspacePath: input.workspacePath,
        readOnly: true,
      }
    : null;
  const participants = buildUnifiedParticipantsInput({
    moderatorModel: input.models.moderator,
    moderatorEffect: input.effects.moderator,
    moderatorPersonaId: input.seatPersonaIds.moderator,
    moderatorSystemPromptId: input.moderatorSystemPromptId,
    moderatorSkills: input.moderatorSkills,
    seatAModel: input.models.a,
    seatAEffect: input.effects.a,
    seatAPersonaId: input.seatPersonaIds.a,
    seatASkills: input.seatASkills,
    seatAAssistant: input.assistants.a,
    seatBModel: input.models.b,
    seatBEffect: input.effects.b,
    seatBPersonaId: input.seatPersonaIds.b,
    seatBSkills: input.seatBSkills,
    seatBAssistant: input.assistants.b,
    extraDebaters: input.extraDebaters,
    roomReferenceScope: referenceScope,
  });
  return {
    participants,
    moderatorSystemPromptId: input.moderatorSystemPromptId,
    referenceScope,
    // Budget defaults are computed by the backend; send only an explicit user override.
    ...(input.totalCallBudgetOverride !== null
      ? { totalCallBudget: input.totalCallBudgetOverride }
      : {}),
    maxConcurrency: DEFAULT_MAX_CONCURRENCY,
  };
}

export function buildForkSessionRequestPayload(input: {
  readonly upToTurnSeq: number;
  readonly branchLabel: string;
  readonly steeringPrompt: string | null;
  readonly upToPhaseId?: string | null | undefined;
  readonly moderatorSystemPromptId?: string | null | undefined;
  readonly applyCurrentPromptBundle?: boolean | undefined;
  readonly hasMultipartySpec: boolean;
  readonly models: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>;
  readonly effects: Readonly<Record<DiscussionParticipantRole, string>>;
  readonly assistants: DiscussionAssistantsMap;
}): ForkDiscussionSessionRequest {
  return {
    upToTurnSeq: input.upToTurnSeq,
    ...(input.upToPhaseId !== undefined ? { upToPhaseId: input.upToPhaseId } : {}),
    ...(input.moderatorSystemPromptId !== undefined
      ? { moderatorSystemPromptId: input.moderatorSystemPromptId }
      : {}),
    ...(input.applyCurrentPromptBundle !== undefined
      ? { applyCurrentPromptBundle: input.applyCurrentPromptBundle }
      : {}),
    branchLabel: input.branchLabel,
    steeringPrompt: input.steeringPrompt,
    ...(!input.hasMultipartySpec
      ? { models: toWireDiscussionModels(input.models, input.effects, input.assistants) }
      : {}),
  };
}

export type IncompatibleResumeErrorCode =
  | 'CORRUPT_PROMPT_SNAPSHOT'
  | 'UNSUPPORTED_PROMPT_BUNDLE'
  | 'UNREPRODUCIBLE_SESSION_INPUT';

export interface IncompatibleResumeErrorInfo {
  readonly code: IncompatibleResumeErrorCode;
  readonly message: string;
}

const INCOMPATIBLE_RESUME_CODES: readonly IncompatibleResumeErrorCode[] = [
  'CORRUPT_PROMPT_SNAPSHOT',
  'UNSUPPORTED_PROMPT_BUNDLE',
  'UNREPRODUCIBLE_SESSION_INPUT',
];

function matchIncompatibleResumeCode(raw: string): IncompatibleResumeErrorCode | null {
  for (const code of INCOMPATIBLE_RESUME_CODES) {
    if (raw === code || raw.includes(code)) {
      return code;
    }
  }
  return null;
}

export function extractIncompatibleResumeError(
  error: unknown,
): IncompatibleResumeErrorInfo | null {
  if (error instanceof GatewayHttpError) {
    const matched = matchIncompatibleResumeCode(error.code) ?? matchIncompatibleResumeCode(error.message);
    if (matched !== null) {
      return { code: matched, message: error.message };
    }
    return null;
  }
  if (error !== null && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
    const matched = matchIncompatibleResumeCode(error.code);
    if (matched !== null) {
      const msg =
        'message' in error && typeof error.message === 'string' && error.message.trim().length > 0
          ? error.message
          : matched;
      return { code: matched, message: msg };
    }
  }
  if (error instanceof Error) {
    const matched = matchIncompatibleResumeCode(error.message);
    if (matched !== null) {
      return { code: matched, message: error.message };
    }
  }
  return null;
}

export function formatIncompatibleResumeNotice(code: IncompatibleResumeErrorCode): string {
  switch (code) {
    case 'CORRUPT_PROMPT_SNAPSHOT':
      return i18n.t('discussionRoom.incompatibleResume.corruptSnapshot');
    case 'UNSUPPORTED_PROMPT_BUNDLE':
      return i18n.t('discussionRoom.incompatibleResume.unsupportedBundle');
    case 'UNREPRODUCIBLE_SESSION_INPUT':
      return i18n.t('discussionRoom.incompatibleResume.unreproducibleInput');
  }
}

export function resolveLatestTurnSeq(
  turns: readonly { readonly turnSeq?: number | undefined }[],
): number {
  let maxSeq = 1;
  turns.forEach((turn, idx) => {
    const candidate = turn.turnSeq ?? idx + 1;
    if (candidate > maxSeq) {
      maxSeq = candidate;
    }
  });
  return maxSeq;
}

export function useModeratorSystemPromptsCatalog(
  active: boolean,
  propPrompts: readonly ModeratorSystemPromptItem[] | undefined,
  discussionClient: DiscussionRoomClient | undefined,
): readonly ModeratorSystemPromptItem[] {
  const [loaded, setLoaded] = useState<{
    readonly client: DiscussionRoomClient;
    readonly items: readonly ModeratorSystemPromptItem[];
  } | null>(null);

  useEffect(() => {
    if (!active || propPrompts !== undefined || discussionClient?.listModeratorPrompts === undefined) {
      return undefined;
    }
    const activeClient = discussionClient;
    const listFn = discussionClient.listModeratorPrompts;
    const controller = new AbortController();
    void listFn(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setLoaded({ client: activeClient, items: res.prompts });
        }
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
    };
  }, [active, propPrompts, discussionClient]);

  if (propPrompts !== undefined) {
    return propPrompts;
  }
  return discussionClient !== undefined && loaded?.client === discussionClient ? loaded.items : [];
}
