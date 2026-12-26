import type {
  DiscussionExtraDebaterRole,
  DiscussionPackSeatConfig,
  DiscussionPackSeatKey,
  DiscussionPersonaItem,
  DiscussionRound1Mode,
} from '../../api/types';
import {
  findBenchmarkModelByIdOrName,
  isAllowedDiscussionAssistantModel,
  requireLoadedModelCatalog,
  type BenchmarkModelSpec,
} from '../../config/modelCatalog';
import type { AgentProfileView } from '../types/uiModels';
import {
  createDefaultSeatAssistantConfig,
  type DiscussionAssistantCount,
  type DiscussionAssistantsMap,
  type DiscussionSeatAssistantConfig,
} from './discussionAssistantConfig';
import {
  DISCUSSION_EXTRA_DEBATER_ROLES,
  type DiscussionEffectsMap,
  type DiscussionModelsMap,
  type DiscussionSeatProfileIdsMap,
} from './discussionRoundtableSeats';
import {
  findMatchingProfile,
  resolvePersonaDefaultBinding,
  resolveProfileModelBinding,
} from './discussionSeatProfileBinding';
import { clampModelEffect } from './orchestrationPromptBuilders';

export interface ExactPackApplicationResult {
  readonly models: DiscussionModelsMap;
  readonly effects: DiscussionEffectsMap;
  readonly seatProfileIds: DiscussionSeatProfileIdsMap;
  readonly assistants: DiscussionAssistantsMap;
  readonly moderatorSkillIds: readonly string[] | null;
  readonly seatASkills: readonly string[] | null;
  readonly seatBSkills: readonly string[] | null;
  readonly seatCSkills: readonly string[] | null;
  readonly seatDSkills: readonly string[] | null;
  readonly seatESkills: readonly string[] | null;
  readonly moderatorPromptId: string | null;
  readonly maxRounds: number | null;
  readonly enableWebSearch: boolean | null;
  readonly round1Mode: DiscussionRound1Mode | null;
}

function clampAssistantCount(raw: number | null | undefined): DiscussionAssistantCount {
  if (raw === 1 || raw === 2 || raw === 3) {
    return raw;
  }
  return 0;
}

function resolveSeatAssistantFromConfig(
  cfg: DiscussionPackSeatConfig,
  fallback: DiscussionSeatAssistantConfig,
): DiscussionSeatAssistantConfig {
  const count = clampAssistantCount(cfg.assistantCount);
  const foundModel =
    cfg.assistantModelId !== undefined && cfg.assistantModelId !== null
      ? findBenchmarkModelByIdOrName(cfg.assistantModelId, cfg.assistantProvider ?? undefined)
      : undefined;
  const model =
    foundModel !== undefined && isAllowedDiscussionAssistantModel(foundModel.id)
      ? foundModel
      : fallback.model;
  const effect = clampModelEffect(model, cfg.assistantEffect ?? model.defaultEffect);
  return {
    count,
    model,
    effect,
    attachedSkills: cfg.assistantSkills ?? [],
  };
}

/**
 * Resolves a saved seat config's EXACT model/effect/profileId WITHOUT skipping quota-exhausted
 * or CLI-disconnected models (Decision A2: preserve exact saved pack models so blocked warnings
 * and the top `가능한 모델로 교체` control appear for explicit user action).
 */
interface ResolvedSeatBinding {
  readonly model: BenchmarkModelSpec;
  readonly effect: string;
  readonly profileId: string | null;
  readonly explicit: boolean;
}

function resolveExactSeatModelBinding(input: {
  readonly config: DiscussionPackSeatConfig | undefined;
  readonly persona: DiscussionPersonaItem | undefined;
  readonly profiles: readonly AgentProfileView[];
  readonly fallbackModel: BenchmarkModelSpec;
  readonly fallbackEffect: string;
  readonly fallbackProfileId: string | null;
}): ResolvedSeatBinding {
  const cfg = input.config;
  if (cfg?.profileId !== undefined && cfg.profileId !== null && cfg.profileId.trim().length > 0) {
    const matched = findMatchingProfile(input.profiles, cfg.profileId);
    const resolved = matched !== undefined ? resolveProfileModelBinding(matched) : null;
    if (matched !== undefined && resolved !== null) {
      return {
        model: resolved.model,
        effect: resolved.effect,
        profileId: matched.profileId,
        explicit: true,
      };
    }
  }
  if (cfg?.modelId !== undefined && cfg.modelId !== null && cfg.modelId.trim().length > 0) {
    const found = findBenchmarkModelByIdOrName(cfg.modelId, cfg.provider ?? undefined);
    if (found !== undefined) {
      return {
        model: found,
        effect: clampModelEffect(found, cfg.effect ?? found.defaultEffect),
        profileId: null,
        explicit: true,
      };
    }
  }
  const personaDefault = resolvePersonaDefaultBinding(input.persona, input.profiles);
  if (personaDefault !== null) {
    return {
      model: personaDefault.model,
      effect: personaDefault.effect,
      profileId: personaDefault.profileId,
      explicit: true,
    };
  }
  return {
    model: input.fallbackModel,
    effect: input.fallbackEffect,
    profileId: input.fallbackProfileId,
    explicit: false,
  };
}

function collectPackExtraRoles(pack: DiscussionPersonaItem): readonly DiscussionExtraDebaterRole[] {
  const seats = pack.seats;
  if (seats === null) {
    return [];
  }
  const c = seats.c?.trim() ?? '';
  if (c.length === 0) {
    return [];
  }
  const d = seats.d?.trim() ?? '';
  if (d.length === 0) {
    return ['c'];
  }
  const e = seats.e?.trim() ?? '';
  return e.length === 0 ? ['c', 'd'] : ['c', 'd', 'e'];
}

function resolveExtraPackSeats(input: {
  readonly pack: DiscussionPersonaItem;
  readonly seatConfigByKey: ReadonlyMap<DiscussionPackSeatKey, DiscussionPackSeatConfig>;
  readonly catalog: readonly DiscussionPersonaItem[];
  readonly profiles: readonly AgentProfileView[];
  readonly currentModels: DiscussionModelsMap;
  readonly currentEffects: DiscussionEffectsMap;
  readonly currentSeatProfileIds: DiscussionSeatProfileIdsMap;
  readonly currentAssistants: DiscussionAssistantsMap;
}): {
  readonly models: Partial<Record<DiscussionExtraDebaterRole, BenchmarkModelSpec>>;
  readonly effects: Partial<Record<DiscussionExtraDebaterRole, string>>;
  readonly seatProfileIds: Partial<Record<DiscussionExtraDebaterRole, string | null>>;
  readonly assistants: Partial<Record<DiscussionExtraDebaterRole, DiscussionSeatAssistantConfig>>;
  readonly skills: Record<DiscussionExtraDebaterRole, readonly string[] | null>;
} {
  const modelCatalog = requireLoadedModelCatalog();
  const fallbackAssistant = createDefaultSeatAssistantConfig(undefined, modelCatalog);
  const models: Partial<Record<DiscussionExtraDebaterRole, BenchmarkModelSpec>> = {};
  const effects: Partial<Record<DiscussionExtraDebaterRole, string>> = {};
  const seatProfileIds: Partial<Record<DiscussionExtraDebaterRole, string | null>> = {};
  const assistants: Partial<Record<DiscussionExtraDebaterRole, DiscussionSeatAssistantConfig>> = {};
  const skills: Record<DiscussionExtraDebaterRole, readonly string[] | null> = {
    c: null,
    d: null,
    e: null,
  };

  for (const role of collectPackExtraRoles(input.pack)) {
    const idx = DISCUSSION_EXTRA_DEBATER_ROLES.indexOf(role);
    const pool = modelCatalog.models.length > 0 ? modelCatalog.models : [modelCatalog.defaultModel];
    const fallbackModel =
      input.currentModels[role] ?? pool[(idx + 2) % pool.length] ?? modelCatalog.defaultModel;
    const cfg = input.seatConfigByKey.get(role);
    const personaId = input.pack.seats?.[role] ?? undefined;
    const resolved = resolveExactSeatModelBinding({
      config: cfg,
      persona: input.catalog.find((item) => item.personaId === personaId),
      profiles: input.profiles,
      fallbackModel,
      fallbackEffect: input.currentEffects[role] ?? fallbackModel.defaultEffect,
      fallbackProfileId: input.currentSeatProfileIds[role] ?? null,
    });
    models[role] = resolved.model;
    effects[role] = resolved.effect;
    seatProfileIds[role] = resolved.profileId;
    const currentAsst = input.currentAssistants[role] ?? fallbackAssistant;
    assistants[role] = cfg !== undefined ? resolveSeatAssistantFromConfig(cfg, currentAsst) : currentAsst;
    skills[role] = cfg !== undefined ? (cfg.attachedSkills ?? []) : [];
  }

  return { models, effects, seatProfileIds, assistants, skills };
}

const ROUNDTABLE_SEAT_KEYS: ReadonlySet<DiscussionPackSeatKey> = new Set([
  'moderator',
  'a',
  'b',
  'c',
  'd',
  'e',
]);

function indexPackSeatConfigs(
  seatConfigs: readonly DiscussionPackSeatConfig[] | undefined,
): ReadonlyMap<DiscussionPackSeatKey, DiscussionPackSeatConfig> {
  const map = new Map<DiscussionPackSeatKey, DiscussionPackSeatConfig>();
  for (const cfg of seatConfigs ?? []) {
    if (ROUNDTABLE_SEAT_KEYS.has(cfg.seat)) {
      map.set(cfg.seat, cfg);
    }
  }
  return map;
}

function resolveCorePackSeatBinding(
  role: 'moderator' | 'a' | 'b',
  input: {
    readonly pack: DiscussionPersonaItem;
    readonly catalog: readonly DiscussionPersonaItem[];
    readonly profiles: readonly AgentProfileView[];
    readonly currentModels: DiscussionModelsMap;
    readonly currentEffects: DiscussionEffectsMap;
    readonly currentSeatProfileIds: DiscussionSeatProfileIdsMap;
  },
  seatConfigByKey: ReadonlyMap<DiscussionPackSeatKey, DiscussionPackSeatConfig>,
): ResolvedSeatBinding {
  const personaId = input.pack.seats?.[role];
  return resolveExactSeatModelBinding({
    config: seatConfigByKey.get(role),
    persona: input.catalog.find((item) => item.personaId === personaId),
    profiles: input.profiles,
    fallbackModel: input.currentModels[role],
    fallbackEffect: input.currentEffects[role],
    fallbackProfileId: input.currentSeatProfileIds[role],
  });
}

function readConfigSkillsOrNull(
  cfg: DiscussionPackSeatConfig | undefined,
): readonly string[] | null {
  return cfg !== undefined ? (cfg.attachedSkills ?? []) : null;
}

function resolveCoreAssistantOrKeep(
  cfg: DiscussionPackSeatConfig | undefined,
  current: DiscussionSeatAssistantConfig,
): DiscussionSeatAssistantConfig {
  return cfg !== undefined ? resolveSeatAssistantFromConfig(cfg, current) : current;
}

/**
 * Computes the complete 3-to-6 seat Discussion setup state when applying a pack, honoring
 * Decision A2 (exact saved models/effects without silent substitution for blocked/exhausted models).
 */
export function resolveExactPackApplication(input: {
  readonly pack: DiscussionPersonaItem;
  readonly catalog: readonly DiscussionPersonaItem[];
  readonly profiles: readonly AgentProfileView[];
  readonly currentModels: DiscussionModelsMap;
  readonly currentEffects: DiscussionEffectsMap;
  readonly currentSeatProfileIds: DiscussionSeatProfileIdsMap;
  readonly currentAssistants: DiscussionAssistantsMap;
}): ExactPackApplicationResult {
  const seatConfigByKey = indexPackSeatConfigs(input.pack.seatConfigs);
  const modCfg = seatConfigByKey.get('moderator');
  const aCfg = seatConfigByKey.get('a');
  const bCfg = seatConfigByKey.get('b');
  const modResolved = resolveCorePackSeatBinding('moderator', input, seatConfigByKey);
  const aResolved = resolveCorePackSeatBinding('a', input, seatConfigByKey);
  const bResolved = resolveCorePackSeatBinding('b', input, seatConfigByKey);
  const extras = resolveExtraPackSeats({ ...input, seatConfigByKey });
  const defaults = input.pack.packDefaults;

  return {
    models: {
      a: aResolved.model,
      moderator: modResolved.model,
      b: bResolved.model,
      ...extras.models,
    },
    effects: {
      a: aResolved.effect,
      moderator: modResolved.effect,
      b: bResolved.effect,
      ...extras.effects,
    },
    seatProfileIds: {
      a: aResolved.profileId,
      moderator: modResolved.profileId,
      b: bResolved.profileId,
      ...extras.seatProfileIds,
    },
    assistants: {
      a: resolveCoreAssistantOrKeep(aCfg, input.currentAssistants.a),
      b: resolveCoreAssistantOrKeep(bCfg, input.currentAssistants.b),
      ...extras.assistants,
    },
    moderatorSkillIds: readConfigSkillsOrNull(modCfg),
    seatASkills: readConfigSkillsOrNull(aCfg),
    seatBSkills: readConfigSkillsOrNull(bCfg),
    seatCSkills: extras.skills.c,
    seatDSkills: extras.skills.d,
    seatESkills: extras.skills.e,
    moderatorPromptId: defaults?.moderatorPromptId ?? null,
    maxRounds: defaults?.maxRounds ?? null,
    enableWebSearch: defaults?.enableWebSearch ?? null,
    round1Mode: defaults?.round1Mode ?? null,
  };
}
