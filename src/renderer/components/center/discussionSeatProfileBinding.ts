import type { DiscussionPersonaItem } from '../../api/types';
import { i18n } from '../../i18n';
import type { ModelAvailability } from '../../config/modelAvailability';
import {
  findBenchmarkModelByIdOrName,
  formatNativeEffectTitle,
  isRetiredBenchmarkModelId,
  type BenchmarkModelSpec,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import type { AgentProfileView } from '../types/uiModels';
import { clampModelEffect } from './orchestrationPromptBuilders';

export interface ResolvedProfileModelBinding {
  readonly model: BenchmarkModelSpec;
  readonly effect: string;
}

export interface ResolvedSeatModelBinding {
  readonly profileId: string | null;
  readonly model: BenchmarkModelSpec;
  readonly effect: string;
}

export interface ResolvableProfileOption {
  readonly profile: AgentProfileView;
  readonly model: BenchmarkModelSpec;
  readonly effect: string;
  readonly usable: boolean;
  readonly blockedReason: string | null;
}

const INACTIVE_PROFILE_STATES: ReadonlySet<string> = new Set(['archived', 'deleted', 'retired']);

function normalizeProviderHint(
  raw: string | null | undefined,
): ModelProviderFamilyTab | undefined {
  if (raw === 'codex' || raw === 'agy' || raw === 'claude') {
    return raw;
  }
  return undefined;
}

/**
 * Resolves an AgentProfile's preferred model + reasoning into an active catalog model & clamped effect.
 * Returns null if the profile has no valid active catalog model configured.
 */
export function resolveProfileModelBinding(
  profile: AgentProfileView,
): ResolvedProfileModelBinding | null {
  const rawModel = profile.preferredModel?.trim() ?? '';
  if (rawModel.length === 0 || isRetiredBenchmarkModelId(rawModel)) {
    return null;
  }
  const providerHint = normalizeProviderHint(profile.cliEngine);
  const model = findBenchmarkModelByIdOrName(rawModel, providerHint);
  if (model === undefined) {
    return null;
  }
  if (providerHint !== undefined && model.provider !== providerHint) {
    return null;
  }
  const rawEffect = profile.preferredReasoning?.trim() ?? '';
  const effect = clampModelEffect(model, rawEffect.length > 0 ? rawEffect : model.defaultEffect);
  return { model, effect };
}

/**
 * Finds an AgentProfile matching a reference by `profileId` or `stableName`.
 */
export function findMatchingProfile(
  profiles: readonly AgentProfileView[],
  ref: string | null | undefined,
): AgentProfileView | undefined {
  const trimmed = ref?.trim() ?? '';
  if (trimmed.length === 0) {
    return undefined;
  }
  const exact = profiles.find(
    (item) => item.profileId === trimmed || item.stableName === trimmed,
  );
  if (exact !== undefined) {
    return exact;
  }
  const lower = trimmed.toLowerCase();
  return profiles.find((item) => item.stableName.toLowerCase() === lower);
}

/**
 * Collects active profiles whose configured preferredModel maps to a valid catalog model.
 */
export function collectResolvableProfileOptions(
  profiles: readonly AgentProfileView[],
  availabilityMap?: ReadonlyMap<string, ModelAvailability>,
): readonly ResolvableProfileOption[] {
  const options: ResolvableProfileOption[] = [];
  for (const profile of profiles) {
    if (INACTIVE_PROFILE_STATES.has(profile.lifecycleState.toLowerCase())) {
      continue;
    }
    const resolved = resolveProfileModelBinding(profile);
    if (resolved === null) {
      continue;
    }
    const availability = availabilityMap?.get(resolved.model.id);
    const usable = availability === undefined || availability.usable;
    options.push({
      profile,
      model: resolved.model,
      effect: resolved.effect,
      usable,
      blockedReason: usable ? null : (availability.reasonText ?? i18n.t('availability.profileUnavailable')),
    });
  }
  return options;
}

function resolvePersonaProfileBinding(
  profileRef: string,
  profiles: readonly AgentProfileView[],
  availabilityMap?: ReadonlyMap<string, ModelAvailability>,
): ResolvedSeatModelBinding | null {
  const matchedProfile = findMatchingProfile(profiles, profileRef);
  if (matchedProfile === undefined) {
    return null;
  }
  const resolved = resolveProfileModelBinding(matchedProfile);
  if (resolved === null || availabilityMap?.get(resolved.model.id)?.usable === false) {
    return null;
  }
  return {
    profileId: matchedProfile.profileId,
    model: resolved.model,
    effect: resolved.effect,
  };
}

function resolvePersonaDirectModelBinding(
  persona: DiscussionPersonaItem,
  availabilityMap?: ReadonlyMap<string, ModelAvailability>,
): ResolvedSeatModelBinding | null {
  const rawModel = persona.defaultModel?.trim() ?? '';
  if (rawModel.length === 0 || isRetiredBenchmarkModelId(rawModel)) {
    return null;
  }
  const providerHint = normalizeProviderHint(persona.defaultProvider);
  const model = findBenchmarkModelByIdOrName(rawModel, providerHint);
  if (model === undefined) {
    return null;
  }
  if (providerHint !== undefined && model.provider !== providerHint) {
    return null;
  }
  if (availabilityMap?.get(model.id)?.usable === false) {
    return null;
  }
  const rawEffect = persona.defaultEffect?.trim() ?? '';
  const effect = clampModelEffect(model, rawEffect.length > 0 ? rawEffect : model.defaultEffect);
  return { profileId: null, model, effect };
}

/**
 * Resolves a persona's optional saved `defaultProfile` or `defaultModel`(+`defaultProvider`/`defaultEffect`)
 * into a concrete seat model/effect/profileId binding, skipping unavailable or retired targets.
 */
export function resolvePersonaDefaultBinding(
  persona: DiscussionPersonaItem | undefined,
  profiles: readonly AgentProfileView[],
  availabilityMap?: ReadonlyMap<string, ModelAvailability>,
): ResolvedSeatModelBinding | null {
  if (persona === undefined) {
    return null;
  }
  const profileRef = persona.defaultProfile?.trim() ?? '';
  if (profileRef.length > 0) {
    return resolvePersonaProfileBinding(profileRef, profiles, availabilityMap);
  }
  return resolvePersonaDirectModelBinding(persona, availabilityMap);
}

/**
 * Formats a compact browser pill label when a persona carries a saved default profile or model binding.
 */
export function formatPersonaDefaultBindingBadge(
  persona: DiscussionPersonaItem,
  profiles: readonly AgentProfileView[],
): string | null {
  const profileRef = persona.defaultProfile?.trim() ?? '';
  if (profileRef.length > 0) {
    const matched = findMatchingProfile(profiles, profileRef);
    return i18n.t('availability.profileTag', { name: matched?.displayName ?? profileRef });
  }
  const rawModel = persona.defaultModel?.trim() ?? '';
  if (rawModel.length === 0) {
    return null;
  }
  const providerHint = normalizeProviderHint(persona.defaultProvider);
  const model = findBenchmarkModelByIdOrName(rawModel, providerHint);
  const modelLabel = model?.displayName ?? rawModel;
  const rawEffect = persona.defaultEffect?.trim() ?? '';
  if (rawEffect.length > 0) {
    return `${modelLabel} · ${formatNativeEffectTitle(rawEffect)}`;
  }
  return modelLabel;
}
