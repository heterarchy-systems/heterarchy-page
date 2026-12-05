import type {
  DiscussionPackSeatConfig,
  DiscussionPackSeatKey,
  DiscussionPersonaItem,
} from '../../api/types';
import {
  findBenchmarkModelByIdOrName,
  isAllowedDiscussionAssistantModel,
  type BenchmarkModelSpec,
} from '../../config/modelCatalog';
import type { AgentProfileView } from '../types/uiModels';
import type {
  DiscussionAssistantCount,
  DiscussionAssistantsMap,
  DiscussionSeatAssistantConfig,
} from './discussionAssistantConfig';
import {
  findMatchingProfile,
  resolvePersonaDefaultBinding,
  resolveProfileModelBinding,
} from './discussionSeatProfileBinding';
import { clampModelEffect } from './orchestrationPromptBuilders';
import type { DiscussionParticipantRole } from './runDiscussion';

export interface ExactPackApplicationResult {
  readonly models: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>;
  readonly effects: Readonly<Record<DiscussionParticipantRole, string>>;
  readonly seatProfileIds: Readonly<Record<DiscussionParticipantRole, string | null>>;
  readonly assistants: DiscussionAssistantsMap;
  readonly moderatorSkillIds: readonly string[] | null;
  readonly seatASkills: readonly string[] | null;
  readonly seatBSkills: readonly string[] | null;
  readonly moderatorPromptId: string | null;
  readonly maxRounds: number | null;
  readonly enableWebSearch: boolean | null;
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
function resolveExactSeatModelBinding(input: {
  readonly config: DiscussionPackSeatConfig | undefined;
  readonly persona: DiscussionPersonaItem | undefined;
  readonly profiles: readonly AgentProfileView[];
  readonly fallbackModel: BenchmarkModelSpec;
  readonly fallbackEffect: string;
  readonly fallbackProfileId: string | null;
}): {
  readonly model: BenchmarkModelSpec;
  readonly effect: string;
  readonly profileId: string | null;
  readonly explicit: boolean;
} {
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

/**
 * Computes the complete 3-seat Triad Discussion setup state when applying a pack, honoring
 * Decision A2 (exact saved models/effects without silent substitution for blocked/exhausted models).
 */
export function resolveExactPackApplication(input: {
  readonly pack: DiscussionPersonaItem;
  readonly catalog: readonly DiscussionPersonaItem[];
  readonly profiles: readonly AgentProfileView[];
  readonly currentModels: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>;
  readonly currentEffects: Readonly<Record<DiscussionParticipantRole, string>>;
  readonly currentSeatProfileIds: Readonly<Record<DiscussionParticipantRole, string | null>>;
  readonly currentAssistants: DiscussionAssistantsMap;
}): ExactPackApplicationResult {
  const seatConfigByKey = new Map<DiscussionPackSeatKey, DiscussionPackSeatConfig>();
  for (const cfg of input.pack.seatConfigs ?? []) {
    if (cfg.seat === 'moderator' || cfg.seat === 'a' || cfg.seat === 'b') {
      seatConfigByKey.set(cfg.seat, cfg);
    }
  }
  const seats = input.pack.seats;

  const modCfg = seatConfigByKey.get('moderator');
  const aCfg = seatConfigByKey.get('a');
  const bCfg = seatConfigByKey.get('b');

  const modResolved = resolveExactSeatModelBinding({
    config: modCfg,
    persona: input.catalog.find((item) => item.personaId === seats?.moderator),
    profiles: input.profiles,
    fallbackModel: input.currentModels.moderator,
    fallbackEffect: input.currentEffects.moderator,
    fallbackProfileId: input.currentSeatProfileIds.moderator,
  });
  const aResolved = resolveExactSeatModelBinding({
    config: aCfg,
    persona: input.catalog.find((item) => item.personaId === seats?.a),
    profiles: input.profiles,
    fallbackModel: input.currentModels.a,
    fallbackEffect: input.currentEffects.a,
    fallbackProfileId: input.currentSeatProfileIds.a,
  });
  const bResolved = resolveExactSeatModelBinding({
    config: bCfg,
    persona: input.catalog.find((item) => item.personaId === seats?.b),
    profiles: input.profiles,
    fallbackModel: input.currentModels.b,
    fallbackEffect: input.currentEffects.b,
    fallbackProfileId: input.currentSeatProfileIds.b,
  });

  return {
    models: {
      a: aResolved.model,
      moderator: modResolved.model,
      b: bResolved.model,
    },
    effects: {
      a: aResolved.effect,
      moderator: modResolved.effect,
      b: bResolved.effect,
    },
    seatProfileIds: {
      a: aResolved.profileId,
      moderator: modResolved.profileId,
      b: bResolved.profileId,
    },
    assistants: {
      a:
        aCfg !== undefined
          ? resolveSeatAssistantFromConfig(aCfg, input.currentAssistants.a)
          : input.currentAssistants.a,
      b:
        bCfg !== undefined
          ? resolveSeatAssistantFromConfig(bCfg, input.currentAssistants.b)
          : input.currentAssistants.b,
    },
    moderatorSkillIds: modCfg !== undefined ? (modCfg.attachedSkills ?? []) : null,
    seatASkills: aCfg !== undefined ? (aCfg.attachedSkills ?? []) : null,
    seatBSkills: bCfg !== undefined ? (bCfg.attachedSkills ?? []) : null,
    moderatorPromptId: input.pack.packDefaults?.moderatorPromptId ?? null,
    maxRounds: input.pack.packDefaults?.maxRounds ?? null,
    enableWebSearch: input.pack.packDefaults?.enableWebSearch ?? null,
  };
}
