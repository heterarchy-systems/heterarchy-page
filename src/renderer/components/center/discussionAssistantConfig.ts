import type { TFunction } from 'i18next';
import type {
  DiscussionDebaterRole,
  DiscussionHarnessRole,
  DiscussionModelsSpec,
  DiscussionSeatAssistantSpec,
} from '../../api/types';
import {
  clampBenchmarkModelEffect,
  getModelCatalogSnapshot,
  isAllowedDiscussionAssistantModel,
  requireLoadedModelCatalog,
  resolveDefaultDiscussionAssistantModel,
  type BenchmarkModelSpec,
  type ModelCatalogSnapshot,
} from '../../config/modelCatalog';

export type { DiscussionDebaterRole };

export type DiscussionAssistantCount = 0 | 1 | 2 | 3;

export const DISCUSSION_ASSISTANT_COUNTS: readonly DiscussionAssistantCount[] = [0, 1, 2, 3];

export interface DiscussionSeatAssistantConfig {
  readonly count: DiscussionAssistantCount;
  readonly model: BenchmarkModelSpec;
  readonly effect: string;
  readonly attachedSkills?: readonly string[] | undefined;
}

function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/**
 * Normalizes `$skill` tokens entered in per-seat or per-assistant skill textareas.
 * Strips optional leading `$`, trims whitespace, skips invalid/overlong items, and deduplicates.
 */
export function normalizeDiscussionSkillList(rawSkills: readonly string[] | undefined): readonly string[] {
  if (rawSkills === undefined || rawSkills.length === 0) {
    return [];
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawSkills) {
    const cleaned = item.trim().replace(/^\$+/, '').trim();
    if (cleaned.length === 0 || cleaned.length > 200 || hasControlCharacter(cleaned)) {
      continue;
    }
    if (!seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  }
  return out;
}

export function parseDiscussionSkillInput(rawText: string): readonly string[] {
  if (rawText.trim().length === 0) {
    return [];
  }
  return normalizeDiscussionSkillList(rawText.split(/[\s,]+/));
}

export function formatDiscussionSkillInput(skills: readonly string[]): string {
  return normalizeDiscussionSkillList(skills)
    .map((id) => `$${id}`)
    .join('\n');
}

export interface DiscussionAssistantsMap {
  readonly a: DiscussionSeatAssistantConfig;
  readonly b: DiscussionSeatAssistantConfig;
  readonly c?: DiscussionSeatAssistantConfig | undefined;
  readonly d?: DiscussionSeatAssistantConfig | undefined;
  readonly e?: DiscussionSeatAssistantConfig | undefined;
}

export function createDefaultSeatAssistantConfig(
  availabilityMap?: ReadonlyMap<string, { readonly usable: boolean }>,
  catalog: ModelCatalogSnapshot = getModelCatalogSnapshot(),
): DiscussionSeatAssistantConfig {
  const defaultModel = resolveDefaultDiscussionAssistantModel(
    availabilityMap,
    requireLoadedModelCatalog(catalog),
  );
  return { count: 0, model: defaultModel, effect: defaultModel.defaultEffect };
}

export function clampDiscussionAssistantCount(
  rawCount: number | null | undefined,
): DiscussionAssistantCount {
  if (rawCount === undefined || rawCount === null || !Number.isFinite(rawCount) || rawCount <= 0) {
    return 0;
  }
  const rounded = Math.trunc(rawCount);
  if (rounded === 1) {
    return 1;
  }
  if (rounded === 2) {
    return 2;
  }
  return 3;
}

export function createDefaultDiscussionAssistants(
  availabilityMap?: ReadonlyMap<string, { readonly usable: boolean }>,
  catalog: ModelCatalogSnapshot = getModelCatalogSnapshot(),
): DiscussionAssistantsMap {
  const defaultModel = resolveDefaultDiscussionAssistantModel(
    availabilityMap,
    requireLoadedModelCatalog(catalog),
  );
  return {
    a: { count: 0, model: defaultModel, effect: defaultModel.defaultEffect },
    b: { count: 0, model: defaultModel, effect: defaultModel.defaultEffect },
  };
}

function findAllowedAssistantModel(
  rawId: string,
  catalog: ModelCatalogSnapshot = getModelCatalogSnapshot(),
): BenchmarkModelSpec | null {
  if (!isAllowedDiscussionAssistantModel(rawId, undefined, catalog)) {
    return null;
  }
  const lower = rawId.trim().replace(/^\/+/, '').split(':')[0]?.trim().toLowerCase() ?? '';
  return (
    catalog.discussionAssistantModels.find(
      (model) => model.id === lower || lower.startsWith(`${model.id}-`),
    ) ?? null
  );
}

export function resolveSeatAssistantFromWire(
  assistantCount: number | undefined,
  assistant: DiscussionSeatAssistantSpec | null | undefined,
  catalog: ModelCatalogSnapshot = getModelCatalogSnapshot(),
): DiscussionSeatAssistantConfig {
  const loaded = requireLoadedModelCatalog(catalog);
  const count = clampDiscussionAssistantCount(assistantCount);
  const fallbackModel = loaded.defaultDiscussionAssistantModel;
  if (assistant === undefined || assistant === null) {
    return {
      count: 0,
      model: fallbackModel,
      effect: fallbackModel.defaultEffect,
    };
  }
  const matched =
    findAllowedAssistantModel(assistant.modelId, loaded) ??
    findAllowedAssistantModel(assistant.id, loaded) ??
    fallbackModel;
  const attachedSkills = normalizeDiscussionSkillList(assistant.attachedSkills);
  return {
    count,
    model: matched,
    effect: clampBenchmarkModelEffect(matched, assistant.effect),
    ...(attachedSkills.length > 0 ? { attachedSkills } : {}),
  };
}

export function sessionAssistantsToRecord(
  models: DiscussionModelsSpec,
  catalog: ModelCatalogSnapshot = getModelCatalogSnapshot(),
): DiscussionAssistantsMap {
  return {
    a: resolveSeatAssistantFromWire(models.a.assistantCount, models.a.assistant, catalog),
    b: resolveSeatAssistantFromWire(models.b.assistantCount, models.b.assistant, catalog),
    ...(models.c != null
      ? { c: resolveSeatAssistantFromWire(models.c.assistantCount, models.c.assistant, catalog) }
      : {}),
    ...(models.d != null
      ? { d: resolveSeatAssistantFromWire(models.d.assistantCount, models.d.assistant, catalog) }
      : {}),
    ...(models.e != null
      ? { e: resolveSeatAssistantFromWire(models.e.assistantCount, models.e.assistant, catalog) }
      : {}),
  };
}

/**
 * Serializes per-seat assistant wire fields.
 * Enforces the Moderator solo invariant (`assistantCount: 0, assistant: null`) unconditionally.
 */
export function toWireSeatAssistantFields(
  role: DiscussionHarnessRole,
  config: DiscussionSeatAssistantConfig | undefined,
  catalog: ModelCatalogSnapshot = getModelCatalogSnapshot(),
): {
  readonly assistantCount: DiscussionAssistantCount;
  readonly assistant: DiscussionSeatAssistantSpec | null;
} {
  if (role === 'moderator' || config === undefined || config.count === 0) {
    return { assistantCount: 0, assistant: null };
  }
  const loaded = requireLoadedModelCatalog(catalog);
  const safeModel =
    findAllowedAssistantModel(config.model.id, loaded) ?? loaded.defaultDiscussionAssistantModel;
  const attachedSkills = normalizeDiscussionSkillList(config.attachedSkills);
  return {
    assistantCount: clampDiscussionAssistantCount(config.count),
    assistant: {
      id: safeModel.id,
      label: safeModel.displayName,
      provider: safeModel.provider,
      modelId: safeModel.id,
      effect: clampBenchmarkModelEffect(safeModel, config.effect),
      ...(attachedSkills.length > 0 ? { attachedSkills } : {}),
    },
  };
}

export function formatSeatAssistantBadge(
  config: DiscussionSeatAssistantConfig | undefined,
  t: TFunction,
): string | null {
  if (config === undefined || config.count === 0) {
    return null;
  }
  return t('discussionArena.assistant.badge', { count: config.count, model: config.model.displayName });
}

const BACKSTAGE_ASSISTANT_LABEL_RE = /^(\[(?:seat-\d+\s*·\s*)?조수\s*#\d+[^\]]*\])\s*(.*)$/;

export function isBackstageAssistantEventLabel(label: string): boolean {
  return BACKSTAGE_ASSISTANT_LABEL_RE.test(label.trim());
}

export function parseBackstageAssistantLabel(
  label: string,
): { readonly prefix: string; readonly rest: string } | null {
  const match = BACKSTAGE_ASSISTANT_LABEL_RE.exec(label.trim());
  if (match === null) {
    return null;
  }
  const prefix = match[1];
  if (prefix === undefined) {
    return null;
  }
  return { prefix, rest: (match[2] ?? '').trim() };
}

function resolveSeatAssistantEntry(
  prev: DiscussionAssistantsMap,
  role: DiscussionDebaterRole,
): DiscussionSeatAssistantConfig {
  return prev[role] ?? createDefaultSeatAssistantConfig();
}

export function updateSeatAssistantCount(
  prev: DiscussionAssistantsMap,
  role: DiscussionDebaterRole,
  count: DiscussionAssistantCount,
): DiscussionAssistantsMap {
  return { ...prev, [role]: { ...resolveSeatAssistantEntry(prev, role), count } };
}

export function updateSeatAssistantModel(
  prev: DiscussionAssistantsMap,
  role: DiscussionDebaterRole,
  model: BenchmarkModelSpec,
): DiscussionAssistantsMap {
  return {
    ...prev,
    [role]: { ...resolveSeatAssistantEntry(prev, role), model, effect: model.defaultEffect },
  };
}

export function updateSeatAssistantEffect(
  prev: DiscussionAssistantsMap,
  role: DiscussionDebaterRole,
  effect: string,
): DiscussionAssistantsMap {
  const current = resolveSeatAssistantEntry(prev, role);
  return {
    ...prev,
    [role]: { ...current, effect: clampBenchmarkModelEffect(current.model, effect) },
  };
}

export function updateSeatAssistantSkills(
  prev: DiscussionAssistantsMap,
  role: DiscussionDebaterRole,
  skills: readonly string[],
): DiscussionAssistantsMap {
  const normalized = normalizeDiscussionSkillList(skills);
  return {
    ...prev,
    [role]: {
      ...resolveSeatAssistantEntry(prev, role),
      attachedSkills: normalized,
    },
  };
}

export function resolveAssistantsOrDefault(
  assistants: DiscussionAssistantsMap | undefined,
): DiscussionAssistantsMap {
  return assistants ?? createDefaultDiscussionAssistants();
}

export function spreadOptionalAssistants(
  assistants: DiscussionAssistantsMap | undefined,
): { readonly assistants?: DiscussionAssistantsMap } {
  return assistants !== undefined ? { assistants } : {};
}
