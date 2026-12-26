import { useSyncExternalStore } from 'react';
import {
  BAKED_EFFORT_SUFFIX_RE,
  NATIVE_RUNNER_EFFORTS,
  decodeModelCatalogResponse,
  isRetiredBenchmarkModelId,
  type BenchmarkModelRoleAffinity,
  type BenchmarkModelRoleEffects,
  type BenchmarkModelSpec,
  type DiscussionSeatDefaultsWire,
  type ModelAffinityRole,
  type ModelCatalogConfig,
  type ModelProviderFamilyTab,
  type NativeRunnerEffort,
} from './modelCatalogDecode';

export {
  NATIVE_RUNNER_EFFORTS,
  decodeModelCatalogResponse,
  isRetiredBenchmarkModelId,
  type BenchmarkModelRoleAffinity,
  type BenchmarkModelRoleEffects,
  type BenchmarkModelSpec,
  type DiscussionSeatDefaultsWire,
  type ModelAffinityRole,
  type ModelCatalogConfig,
  type ModelProviderFamilyTab,
  type NativeRunnerEffort,
};

export interface DiscussionSeatDefaultsSnapshot {
  readonly a: BenchmarkModelSpec;
  readonly moderator: BenchmarkModelSpec;
  readonly b: BenchmarkModelSpec;
}

interface ModelCatalogSnapshotBase {
  readonly models: readonly BenchmarkModelSpec[];
  readonly modelsById: ReadonlyMap<string, BenchmarkModelSpec>;
  readonly discussionAssistantModelIds: readonly string[];
  readonly discussionAssistantModels: readonly BenchmarkModelSpec[];
  readonly effectTitles: Readonly<Record<string, string>>;
  readonly effectRunnerEfforts: Readonly<Record<string, string>>;
  readonly canonicalMultiEffectBaseIds: ReadonlySet<string>;
}

export interface UnloadedModelCatalogSnapshot extends ModelCatalogSnapshotBase {
  readonly loaded: false;
  readonly catalogVersion: null;
  readonly defaultModelId: null;
  readonly defaultModel: null;
  readonly defaultDiscussionAssistantModel: null;
  readonly discussionSeatDefaults: null;
}

export interface LoadedModelCatalogSnapshot extends ModelCatalogSnapshotBase {
  readonly loaded: true;
  readonly catalogVersion: string;
  readonly defaultModelId: string;
  readonly defaultModel: BenchmarkModelSpec;
  readonly defaultDiscussionAssistantModel: BenchmarkModelSpec;
  readonly discussionSeatDefaults: DiscussionSeatDefaultsSnapshot;
}

export type ModelCatalogSnapshot = UnloadedModelCatalogSnapshot | LoadedModelCatalogSnapshot;

const UNLOADED_SNAPSHOT: UnloadedModelCatalogSnapshot = {
  loaded: false,
  catalogVersion: null,
  models: [],
  modelsById: new Map<string, BenchmarkModelSpec>(),
  defaultModelId: null,
  defaultModel: null,
  discussionAssistantModelIds: [],
  discussionAssistantModels: [],
  defaultDiscussionAssistantModel: null,
  discussionSeatDefaults: null,
  effectTitles: {},
  effectRunnerEfforts: {},
  canonicalMultiEffectBaseIds: new Set<string>(),
};

const LEGACY_AGY_MODEL_ALIASES: Readonly<Record<string, string>> = {
  'claude-opus-5-5-low': 'claude-opus-5-5',
  'claude-opus-5-5-medium': 'claude-opus-5-5',
  'claude-opus-5-5-high': 'claude-opus-5-5',
  'claude-sonnet-5-5-low': 'claude-sonnet-5-5',
  'claude-sonnet-5-5-medium': 'claude-sonnet-5-5',
  'claude-sonnet-5-5-high': 'claude-sonnet-5-5',
};

const AGY_CLAUDE_BASE_MAP: Readonly<Record<string, string>> = {
  'claude-opus-5-5': 'agy/claude-opus-5-5',
  'claude-sonnet-5-5': 'agy/claude-sonnet-5-5',
};

const RETIRED_GPT6_SOL_RE = /^gpt-6[\s-]+sol(?:[\s-]|$)/i;
const RETIRED_GPT56_SOL_RE = /^gpt-5\.6[\s-]+sol(?:[\s-]|$)/i;
const RETIRED_GPT56_TERRA_RE = /^gpt-5\.6[\s-]+terra(?:[\s-]|$)/i;
const RETIRED_GEMINI_38_FLASH_RE = /^(?:agy\/)?gemini[\s-]+3[.-]8[\s-]+flash(?:[\s-:]|$)/i;
const RETIRED_GEMINI_4_ARGON_RE = /^(?:agy\/)?gemini[\s-]+4[\s-]+argon(?:[\s-:]|$)/i;

const listeners = new Set<() => void>();
let currentConfig: ModelCatalogConfig | null = null;
let currentSnapshot: ModelCatalogSnapshot = UNLOADED_SNAPSHOT;

function areStringArraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

function areStringRecordsEqual(
  a: Readonly<Record<string, string>>,
  b: Readonly<Record<string, string>>,
): boolean {
  const keysA = Object.keys(a);
  if (keysA.length !== Object.keys(b).length) {
    return false;
  }
  for (const key of keysA) {
    if (!Object.hasOwn(b, key) || a[key] !== b[key]) {
      return false;
    }
  }
  return true;
}

const AFFINITY_ROLES: readonly ModelAffinityRole[] = [
  'COORDINATOR',
  'RESEARCHER',
  'LEADER_CANDIDATE',
  'WORKER',
  'REVIEWER',
  'VERIFIER',
  'SYNTHESIZER',
];

function areRoleMapsEqual(a: BenchmarkModelSpec, b: BenchmarkModelSpec): boolean {
  for (const role of AFFINITY_ROLES) {
    if (
      a.roleAffinity[role] !== b.roleAffinity[role] ||
      a.recommendedEffects[role] !== b.recommendedEffects[role]
    ) {
      return false;
    }
  }
  return true;
}

function areModelSpecsEqual(a: BenchmarkModelSpec, b: BenchmarkModelSpec): boolean {
  const scalarsMatch =
    a.id === b.id &&
    a.provider === b.provider &&
    a.displayName === b.displayName &&
    a.defaultEffect === b.defaultEffect &&
    a.supportsFastMode === b.supportsFastMode &&
    a.strengthLabel === b.strengthLabel;
  return scalarsMatch && areStringArraysEqual(a.effects, b.effects) && areRoleMapsEqual(a, b);
}

function areCatalogHeadersEqual(a: ModelCatalogConfig, b: ModelCatalogConfig): boolean {
  return (
    a.catalogVersion === b.catalogVersion &&
    a.defaultModelId === b.defaultModelId &&
    a.defaultDiscussionAssistantModelId === b.defaultDiscussionAssistantModelId &&
    a.discussionSeatDefaults.a === b.discussionSeatDefaults.a &&
    a.discussionSeatDefaults.moderator === b.discussionSeatDefaults.moderator &&
    a.discussionSeatDefaults.b === b.discussionSeatDefaults.b
  );
}

function areModelCatalogConfigsEqual(a: ModelCatalogConfig, b: ModelCatalogConfig): boolean {
  if (
    !areCatalogHeadersEqual(a, b) ||
    !areStringArraysEqual(a.discussionAssistantModelIds, b.discussionAssistantModelIds) ||
    !areStringRecordsEqual(a.effectTitles, b.effectTitles) ||
    !areStringRecordsEqual(a.effectRunnerEfforts, b.effectRunnerEfforts) ||
    a.models.length !== b.models.length
  ) {
    return false;
  }
  for (let i = 0; i < a.models.length; i += 1) {
    const left = a.models[i];
    const right = b.models[i];
    if (left === undefined || right === undefined || !areModelSpecsEqual(left, right)) {
      return false;
    }
  }
  return true;
}

function buildHydratedSnapshot(config: ModelCatalogConfig): LoadedModelCatalogSnapshot {
  const firstModel = config.models[0];
  if (firstModel === undefined) {
    throw new RangeError('Model catalog config must include at least one model');
  }
  const modelsById = new Map<string, BenchmarkModelSpec>();
  const canonicalMultiEffectBaseIds = new Set<string>();
  for (const model of config.models) {
    modelsById.set(model.id, model);
    if ((model.provider === 'agy' || model.provider === 'claude') && model.effects.length > 1) {
      canonicalMultiEffectBaseIds.add(model.id.toLowerCase());
    }
  }
  const defaultModel = modelsById.get(config.defaultModelId) ?? firstModel;
  const discussionAssistantModels: BenchmarkModelSpec[] = [];
  for (const id of config.discussionAssistantModelIds) {
    const spec = modelsById.get(id);
    if (spec !== undefined) {
      discussionAssistantModels.push(spec);
    }
  }
  const defaultDiscussionAssistantModel =
    modelsById.get(config.defaultDiscussionAssistantModelId) ??
    discussionAssistantModels[0] ??
    defaultModel;
  const discussionSeatDefaults: DiscussionSeatDefaultsSnapshot = {
    a: modelsById.get(config.discussionSeatDefaults.a) ?? defaultModel,
    moderator: modelsById.get(config.discussionSeatDefaults.moderator) ?? defaultModel,
    b: modelsById.get(config.discussionSeatDefaults.b) ?? defaultModel,
  };

  return {
    loaded: true,
    catalogVersion: config.catalogVersion,
    models: config.models,
    modelsById,
    defaultModelId: defaultModel.id,
    defaultModel,
    discussionAssistantModelIds: config.discussionAssistantModelIds,
    discussionAssistantModels,
    defaultDiscussionAssistantModel,
    discussionSeatDefaults,
    effectTitles: config.effectTitles,
    effectRunnerEfforts: config.effectRunnerEfforts,
    canonicalMultiEffectBaseIds,
  };
}

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeModelCatalog(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getModelCatalogSnapshot(): ModelCatalogSnapshot {
  return currentSnapshot;
}

export function requireLoadedModelCatalog(
  catalog: ModelCatalogSnapshot = currentSnapshot,
): LoadedModelCatalogSnapshot {
  if (!catalog.loaded) {
    throw new Error('Model catalog is not loaded yet');
  }
  return catalog;
}

export function useModelCatalog(): ModelCatalogSnapshot {
  return useSyncExternalStore(
    subscribeModelCatalog,
    getModelCatalogSnapshot,
    getModelCatalogSnapshot,
  );
}

/**
 * Hydrates the reactive model catalog store with a validated `ModelCatalogConfig`.
 * Idempotent: when `config` equals the currently hydrated catalog, returns the exact existing
 * snapshot reference and emits zero subscriber notifications.
 */
export function hydrateModelCatalog(config: ModelCatalogConfig): LoadedModelCatalogSnapshot {
  if (
    currentConfig !== null &&
    currentSnapshot.loaded &&
    areModelCatalogConfigsEqual(currentConfig, config)
  ) {
    return currentSnapshot;
  }
  currentConfig = config;
  const nextSnapshot = buildHydratedSnapshot(config);
  currentSnapshot = nextSnapshot;
  emitChange();
  return nextSnapshot;
}

/**
 * Test-isolation helper: resets the module-level catalog singleton back to unloaded state.
 */
export function resetModelCatalog(): void {
  if (currentConfig === null && currentSnapshot === UNLOADED_SNAPSHOT) {
    return;
  }
  currentConfig = null;
  currentSnapshot = UNLOADED_SNAPSHOT;
  emitChange();
}

/**
 * Normalizes legacy persisted AGY / Claude Code model IDs (e.g. `claude-opus-5-5-high`,
 * `claude/claude-opus-5-5`) to their canonical base catalog IDs so `--model` never
 * conflicts with `--effort`. When `providerHint === 'agy'`, legacy `claude-opus-5-5` /
 * `claude-sonnet-5-5` resolve to the `agy/` 3P namespace.
 */
export function canonicalizeBenchmarkModelId(
  rawId: string,
  providerHint?: ModelProviderFamilyTab,
  catalog: ModelCatalogSnapshot = currentSnapshot,
): string {
  const trimmed = rawId.trim();
  if (trimmed.length === 0) {
    return trimmed;
  }
  const lowerWithoutClaudePrefix = trimmed.toLowerCase().replace(/^claude\//, '');
  let canonical = Object.hasOwn(LEGACY_AGY_MODEL_ALIASES, lowerWithoutClaudePrefix)
    ? LEGACY_AGY_MODEL_ALIASES[lowerWithoutClaudePrefix]
    : undefined;
  if (canonical === undefined) {
    const stripped = lowerWithoutClaudePrefix.replace(BAKED_EFFORT_SUFFIX_RE, '');
    if (
      stripped !== lowerWithoutClaudePrefix &&
      catalog.canonicalMultiEffectBaseIds.has(stripped)
    ) {
      canonical = stripped;
    } else if (catalog.canonicalMultiEffectBaseIds.has(lowerWithoutClaudePrefix)) {
      canonical = lowerWithoutClaudePrefix;
    } else {
      canonical = trimmed.replace(/^claude\//i, '');
    }
  }
  if (providerHint === 'agy') {
    const lowerCanonical = canonical.toLowerCase();
    const agyMapped = Object.hasOwn(AGY_CLAUDE_BASE_MAP, lowerCanonical)
      ? AGY_CLAUDE_BASE_MAP[lowerCanonical]
      : undefined;
    if (agyMapped !== undefined) {
      return agyMapped;
    }
  }
  return canonical;
}

/**
 * Migrates retired persisted UI model IDs/names to their active catalog successors:
 * - `gpt-5.6-sol` / `gpt-6-sol` -> `gpt-6.1-sol`
 * - `gpt-5.6-terra` -> `gpt-6.1-terra`
 * - `gemini-3.8-flash*` / `gemini-3-8-flash*` / `gemini-4-argon*` -> `gemini-helium`
 */
export function migrateRetiredBenchmarkModelId(
  rawId: string,
  providerHint?: ModelProviderFamilyTab,
  catalog: ModelCatalogSnapshot = currentSnapshot,
): string {
  const trimmed = rawId.trim();
  if (trimmed.length === 0) {
    return trimmed;
  }
  if (RETIRED_GPT56_SOL_RE.test(trimmed) || RETIRED_GPT6_SOL_RE.test(trimmed)) {
    return 'gpt-6.1-sol';
  }
  if (RETIRED_GPT56_TERRA_RE.test(trimmed)) {
    return 'gpt-6.1-terra';
  }
  if (RETIRED_GEMINI_38_FLASH_RE.test(trimmed) || RETIRED_GEMINI_4_ARGON_RE.test(trimmed)) {
    return 'gemini-helium';
  }
  return canonicalizeBenchmarkModelId(trimmed, providerHint, catalog);
}

function normalizeAssistantBaseId(
  rawId: string,
  allowedIds: readonly string[],
): string {
  const trimmed = rawId.trim().replace(/^\/+/, '');
  const withoutColon = trimmed.split(':')[0] ?? trimmed;
  const lower = withoutColon.trim().toLowerCase();
  if (allowedIds.includes(lower)) {
    return lower;
  }
  return lower.replace(BAKED_EFFORT_SUFFIX_RE, '');
}

/**
 * Returns `true` strictly when `rawId` belongs to the catalog's Discussion backstage assistant
 * pool and matches `provider` when supplied.
 */
export function isAllowedDiscussionAssistantModel(
  rawId: string,
  provider?: ModelProviderFamilyTab,
  catalog: ModelCatalogSnapshot = currentSnapshot,
): boolean {
  const baseId = normalizeAssistantBaseId(rawId, catalog.discussionAssistantModelIds);
  if (!catalog.discussionAssistantModelIds.includes(baseId)) {
    return false;
  }
  if (provider === undefined) {
    return true;
  }
  const matched = catalog.modelsById.get(baseId);
  return matched !== undefined && matched.provider === provider;
}

/**
 * Picks the default Discussion backstage assistant model, falling back to the
 * first usable model in the assistant pool when the default is unavailable.
 */
export function resolveDefaultDiscussionAssistantModel(
  availabilityMap: ReadonlyMap<string, { readonly usable: boolean }> | undefined,
  catalog: LoadedModelCatalogSnapshot,
): BenchmarkModelSpec;
export function resolveDefaultDiscussionAssistantModel(
  availabilityMap?: ReadonlyMap<string, { readonly usable: boolean }>,
  catalog?: ModelCatalogSnapshot,
): BenchmarkModelSpec | null;
export function resolveDefaultDiscussionAssistantModel(
  availabilityMap?: ReadonlyMap<string, { readonly usable: boolean }>,
  catalog: ModelCatalogSnapshot = currentSnapshot,
): BenchmarkModelSpec | null {
  const fallback = catalog.defaultDiscussionAssistantModel;
  if (fallback === null) {
    return null;
  }
  if (availabilityMap === undefined) {
    return fallback;
  }
  if (availabilityMap.get(fallback.id)?.usable !== false) {
    return fallback;
  }
  return (
    catalog.discussionAssistantModels.find(
      (model) => availabilityMap.get(model.id)?.usable !== false,
    ) ?? fallback
  );
}

export function formatNativeEffectTitle(
  effect: string,
  catalog: ModelCatalogSnapshot = currentSnapshot,
): string {
  return Object.hasOwn(catalog.effectTitles, effect) ? (catalog.effectTitles[effect] ?? effect) : effect;
}

export function findBenchmarkModelByIdOrName(
  rawId: string,
  providerHint?: ModelProviderFamilyTab,
  catalog: ModelCatalogSnapshot = currentSnapshot,
): BenchmarkModelSpec | undefined {
  const canonicalId = canonicalizeBenchmarkModelId(rawId, providerHint, catalog);
  if (providerHint !== undefined) {
    const providerMatch = catalog.models.find(
      (item) =>
        item.provider === providerHint && (item.id === canonicalId || item.displayName === rawId),
    );
    if (providerMatch !== undefined) {
      return providerMatch;
    }
  }
  return catalog.models.find((item) => item.id === canonicalId || item.displayName === rawId);
}

export function clampBenchmarkModelEffect(
  model: BenchmarkModelSpec,
  requestedEffect: string,
): string {
  const trimmed = requestedEffect.trim();
  if (trimmed.length > 0 && model.effects.includes(trimmed)) {
    return trimmed;
  }
  return model.defaultEffect;
}

export function isExcludedBenchmarkModelId(
  modelId: string,
  excludedModelIds: readonly string[] | undefined,
  catalog: ModelCatalogSnapshot = currentSnapshot,
): boolean {
  if (excludedModelIds === undefined || excludedModelIds.length === 0) {
    return false;
  }
  const candidate = canonicalizeBenchmarkModelId(modelId, undefined, catalog).trim().toLowerCase();
  if (candidate.length === 0) {
    return true;
  }
  const candidateWithoutProvider = candidate.replace(/^(?:agy|claude)\//, '');
  return excludedModelIds.some((raw) => {
    const excluded = canonicalizeBenchmarkModelId(raw, undefined, catalog).trim().toLowerCase();
    if (excluded.length === 0) {
      return false;
    }
    if (excluded === '*') {
      return true;
    }
    const isFamilyToken = excluded === 'gpt' || excluded === 'gemini' || excluded === 'claude';
    return (
      candidate === excluded ||
      candidate.startsWith(`${excluded}-`) ||
      candidate.startsWith(`${excluded}:`) ||
      candidate.startsWith(`${excluded}.`) ||
      (isFamilyToken && candidateWithoutProvider.startsWith(`${excluded}-`))
    );
  });
}
