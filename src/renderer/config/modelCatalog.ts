import { parse as parseYaml } from 'yaml';
import rawModelsYaml from './models.yaml?raw';

export type ModelProviderFamilyTab = 'codex' | 'agy' | 'claude';

export type ModelAffinityRole = 'COORDINATOR' | 'LEADER_CANDIDATE' | 'WORKER' | 'VERIFIER';

export type BenchmarkModelRoleAffinity = Readonly<Record<ModelAffinityRole, number>>;

export type BenchmarkModelRoleEffects = Readonly<Partial<Record<ModelAffinityRole, string>>>;

export interface BenchmarkModelSpec {
  readonly id: string;
  readonly provider: ModelProviderFamilyTab;
  readonly displayName: string;
  readonly effects: readonly string[];
  readonly defaultEffect: string;
  readonly supportsFastMode: boolean;
  readonly strengthLabel: string;
  readonly roleAffinity: BenchmarkModelRoleAffinity;
  readonly recommendedEffects: BenchmarkModelRoleEffects;
}

export interface ModelCatalogConfig {
  readonly defaultModelId: string;
  readonly defaultModel: BenchmarkModelSpec;
  readonly models: readonly BenchmarkModelSpec[];
  readonly effectTitles: Readonly<Record<string, string>>;
}

const DEFAULT_ROLE_AFFINITY: BenchmarkModelRoleAffinity = {
  COORDINATOR: 70,
  LEADER_CANDIDATE: 70,
  WORKER: 70,
  VERIFIER: 70,
};

const FALLBACK_DEFAULT_MODEL: BenchmarkModelSpec = {
  id: 'gpt-6.2-astra',
  provider: 'codex',
  displayName: 'GPT-6.2 Astra',
  effects: ['low', 'medium', 'high', 'xhigh', 'ultra'],
  defaultEffect: 'high',
  supportsFastMode: true,
  strengthLabel: '총괄·작업 분해',
  roleAffinity: {
    COORDINATOR: 100,
    LEADER_CANDIDATE: 95,
    WORKER: 84,
    VERIFIER: 84,
  },
  recommendedEffects: {
    COORDINATOR: 'high',
    LEADER_CANDIDATE: 'high',
    WORKER: 'high',
    VERIFIER: 'xhigh',
  },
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

const BAKED_EFFORT_SUFFIX_RE = /-(?:low|medium|high|xhigh|max|extra)$/i;

const CANONICAL_MULTI_EFFECT_BASE_IDS: ReadonlySet<string> = new Set([
  'agy/claude-opus-5-5',
  'agy/claude-sonnet-5-5',
  'claude-fable-5-2',
  'claude-opus-5-5',
  'claude-sonnet-5-5',
  'claude-haiku-5-5',
  'gemini-4-neon',
  'gemini-4-hydrogen',
  'gemini-4-carbon',
  'gemini-4-argon',
]);

const RETIRED_GPT5_MODEL_RE = /^gpt-5(?:[.\s-]|$)/i;
const RETIRED_GPT6_SOL_RE = /^gpt-6[\s-]+sol(?:[\s-]|$)/i;
const RETIRED_GPT56_SOL_RE = /^gpt-5\.6[\s-]+sol(?:[\s-]|$)/i;
const RETIRED_GPT56_TERRA_RE = /^gpt-5\.6[\s-]+terra(?:[\s-]|$)/i;
const RETIRED_GEMINI_38_FLASH_RE = /^gemini[\s-]+3[.-]8[\s-]+flash(?:[\s-]|$)/i;

/**
 * Returns `true` for retired model identifiers/names (`gpt-5*` / `gpt-5.6*`, exact or
 * effort-suffixed `gpt-6-sol` [never `gpt-6.1-sol` / `gpt-6.2-sol`], and
 * `gemini-3.8-flash*` / `gemini-3-8-flash*`).
 */
export function isRetiredBenchmarkModelId(rawId: string): boolean {
  const trimmed = rawId.trim();
  if (trimmed.length === 0) {
    return false;
  }
  return (
    RETIRED_GPT5_MODEL_RE.test(trimmed) ||
    RETIRED_GPT6_SOL_RE.test(trimmed) ||
    RETIRED_GEMINI_38_FLASH_RE.test(trimmed)
  );
}

/**
 * Normalizes legacy persisted AGY / Claude Code model IDs (e.g. `claude-opus-5-5-high`,
 * `claude/claude-opus-5-5`) to their canonical base `models.yaml` IDs so `--model` never
 * conflicts with `--effort`. When `providerHint === 'agy'`, legacy `claude-opus-5-5` /
 * `claude-sonnet-5-5` resolve to the `agy/` 3P namespace.
 */
export function canonicalizeBenchmarkModelId(
  rawId: string,
  providerHint?: ModelProviderFamilyTab,
): string {
  const trimmed = rawId.trim();
  if (trimmed.length === 0) {
    return trimmed;
  }
  const lowerWithoutClaudePrefix = trimmed.toLowerCase().replace(/^claude\//, '');
  let canonical = LEGACY_AGY_MODEL_ALIASES[lowerWithoutClaudePrefix];
  if (canonical === undefined) {
    const stripped = lowerWithoutClaudePrefix.replace(BAKED_EFFORT_SUFFIX_RE, '');
    if (stripped !== lowerWithoutClaudePrefix && CANONICAL_MULTI_EFFECT_BASE_IDS.has(stripped)) {
      canonical = stripped;
    } else if (CANONICAL_MULTI_EFFECT_BASE_IDS.has(lowerWithoutClaudePrefix)) {
      canonical = lowerWithoutClaudePrefix;
    } else {
      canonical = trimmed.replace(/^claude\//i, '');
    }
  }
  if (providerHint === 'agy') {
    const agyMapped = AGY_CLAUDE_BASE_MAP[canonical.toLowerCase()];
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
 * - `gemini-3.8-flash*` / `gemini-3-8-flash*` -> `gemini-4-argon`
 */
export function migrateRetiredBenchmarkModelId(
  rawId: string,
  providerHint?: ModelProviderFamilyTab,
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
  if (RETIRED_GEMINI_38_FLASH_RE.test(trimmed)) {
    return 'gemini-4-argon';
  }
  return canonicalizeBenchmarkModelId(trimmed, providerHint);
}

function assertValidCatalogModelId(
  id: string,
  provider: ModelProviderFamilyTab,
  effects: readonly string[],
): void {
  if (isRetiredBenchmarkModelId(id)) {
    throw new Error(`Retired model id "${id}" cannot be registered in models.yaml`);
  }
  if (
    (provider === 'agy' || provider === 'claude') &&
    effects.length > 1 &&
    BAKED_EFFORT_SUFFIX_RE.test(id)
  ) {
    throw new Error(
      `Invalid ${provider.toUpperCase()} model id "${id}": model id must not bake an effort suffix when multiple effects are configured`,
    );
  }
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isProviderFamily(value: unknown): value is ModelProviderFamilyTab {
  return value === 'codex' || value === 'agy' || value === 'claude';
}

function decodeAffinityScore(raw: unknown, fallback: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, Math.min(100, Math.round(raw)));
  }
  return fallback;
}

function decodeRoleAffinity(raw: unknown): BenchmarkModelRoleAffinity {
  if (!isRecord(raw)) {
    return DEFAULT_ROLE_AFFINITY;
  }
  return {
    COORDINATOR: decodeAffinityScore(raw.COORDINATOR, DEFAULT_ROLE_AFFINITY.COORDINATOR),
    LEADER_CANDIDATE: decodeAffinityScore(
      raw.LEADER_CANDIDATE,
      DEFAULT_ROLE_AFFINITY.LEADER_CANDIDATE,
    ),
    WORKER: decodeAffinityScore(raw.WORKER, DEFAULT_ROLE_AFFINITY.WORKER),
    VERIFIER: decodeAffinityScore(raw.VERIFIER, DEFAULT_ROLE_AFFINITY.VERIFIER),
  };
}

function decodeRecommendedEffects(
  raw: unknown,
  validEffects: readonly string[],
): BenchmarkModelRoleEffects {
  if (!isRecord(raw)) {
    return {};
  }
  const result: Partial<Record<ModelAffinityRole, string>> = {};
  const roles: readonly ModelAffinityRole[] = [
    'COORDINATOR',
    'LEADER_CANDIDATE',
    'WORKER',
    'VERIFIER',
  ];
  for (const role of roles) {
    const val = raw[role];
    if (typeof val === 'string' && validEffects.includes(val)) {
      result[role] = val;
    }
  }
  return result;
}

function decodeModelEntry(entry: unknown, index: number): BenchmarkModelSpec {
  if (!isRecord(entry)) {
    throw new Error(`Invalid model entry at index ${String(index)}: expected mapping`);
  }
  const id = entry.id;
  const provider = entry.provider;
  const displayName = entry.displayName;
  const rawEffects = entry.effects;
  const defaultEffect = entry.defaultEffect;
  const rawSupportsFastMode = entry.supportsFastMode;
  const rawStrengthLabel = entry.strengthLabel;

  if (typeof id !== 'string' || id.trim().length === 0) {
    throw new Error(`Invalid model id at index ${String(index)}`);
  }
  if (!isProviderFamily(provider)) {
    throw new Error(`Invalid provider for model "${id}": expected "codex", "agy", or "claude"`);
  }
  if (typeof displayName !== 'string' || displayName.trim().length === 0) {
    throw new Error(`Invalid displayName for model "${id}"`);
  }
  if (!Array.isArray(rawEffects) || rawEffects.length === 0) {
    throw new Error(`Invalid effects list for model "${id}": must be a non-empty list`);
  }
  const effects: string[] = [];
  for (const item of rawEffects) {
    if (typeof item !== 'string' || item.trim().length === 0) {
      throw new Error(`Invalid effect token in model "${id}"`);
    }
    effects.push(item);
  }
  if (typeof defaultEffect !== 'string' || !effects.includes(defaultEffect)) {
    throw new Error(
      `Invalid defaultEffect "${String(defaultEffect)}" for model "${id}": must be included in effects`,
    );
  }
  assertValidCatalogModelId(id, provider, effects);
  const supportsFastMode =
    typeof rawSupportsFastMode === 'boolean' ? rawSupportsFastMode : provider === 'codex';
  const strengthLabel =
    typeof rawStrengthLabel === 'string' && rawStrengthLabel.trim().length > 0
      ? rawStrengthLabel.trim()
      : provider === 'codex'
        ? '범용 추론·실행'
        : '멀티모달·구현';
  const roleAffinity = decodeRoleAffinity(entry.roleAffinity);
  const recommendedEffects = decodeRecommendedEffects(entry.recommendedEffects, effects);

  return {
    id,
    provider,
    displayName,
    effects,
    defaultEffect,
    supportsFastMode,
    strengthLabel,
    roleAffinity,
    recommendedEffects,
  };
}

function decodeEffectTitles(raw: unknown): Readonly<Record<string, string>> {
  if (!isRecord(raw)) {
    return {};
  }
  const titles: Record<string, string> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (typeof val === 'string' && val.trim().length > 0) {
      titles[key] = val;
    }
  }
  return titles;
}

/**
 * Parses and validates a YAML model catalog string into a strictly typed `ModelCatalogConfig`.
 */
export function parseModelCatalogYaml(yamlSource: string): ModelCatalogConfig {
  const parsed: unknown = parseYaml(yamlSource);
  if (!isRecord(parsed)) {
    throw new Error('Invalid models.yaml root: expected a YAML mapping');
  }
  const rawModels = parsed.models;
  if (!Array.isArray(rawModels) || rawModels.length === 0) {
    throw new Error('Invalid models.yaml: "models" must be a non-empty sequence');
  }
  const models = rawModels.map((entry, idx) => decodeModelEntry(entry, idx));
  const rawDefaultId = parsed.defaultModelId;
  const defaultModelId =
    typeof rawDefaultId === 'string' && rawDefaultId.trim().length > 0
      ? rawDefaultId
      : (models[0]?.id ?? FALLBACK_DEFAULT_MODEL.id);
  const defaultModel =
    models.find((m) => m.id === defaultModelId) ?? models[0] ?? FALLBACK_DEFAULT_MODEL;
  const effectTitles = decodeEffectTitles(parsed.effectTitles);

  return {
    defaultModelId: defaultModel.id,
    defaultModel,
    models,
    effectTitles,
  };
}

export const MODEL_CATALOG: ModelCatalogConfig = parseModelCatalogYaml(rawModelsYaml);

export const BENCHMARK_MODELS: readonly BenchmarkModelSpec[] = MODEL_CATALOG.models;

export const DEFAULT_BENCHMARK_MODEL: BenchmarkModelSpec = MODEL_CATALOG.defaultModel;

/**
 * Exact allowlist for silent backstage Discussion assistants (`조수`),
 * usable cross-provider regardless of the owning debater's seat provider.
 */
export const DISCUSSION_ASSISTANT_MODEL_IDS = [
  'gpt-6.1-terra',
  'gpt-6-luna',
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'claude-sonnet-5-5',
  'claude-haiku-5-5',
] as const;

export type DiscussionAssistantModelId = (typeof DISCUSSION_ASSISTANT_MODEL_IDS)[number];

const DISCUSSION_ASSISTANT_MODEL_ID_SET: ReadonlySet<string> = new Set(
  DISCUSSION_ASSISTANT_MODEL_IDS,
);

export const DISCUSSION_ASSISTANT_MODELS: readonly BenchmarkModelSpec[] =
  DISCUSSION_ASSISTANT_MODEL_IDS.map((id) => BENCHMARK_MODELS.find((m) => m.id === id)).filter(
    (model): model is BenchmarkModelSpec => model !== undefined,
  );

export const DEFAULT_DISCUSSION_ASSISTANT_MODEL: BenchmarkModelSpec =
  DISCUSSION_ASSISTANT_MODELS.find((m) => m.id === 'gpt-6.1-terra') ??
  DISCUSSION_ASSISTANT_MODELS[0] ??
  DEFAULT_BENCHMARK_MODEL;

function normalizeAssistantBaseId(rawId: string): string {
  const trimmed = rawId.trim().replace(/^\/+/, '');
  const withoutColon = trimmed.split(':')[0] ?? trimmed;
  const lower = withoutColon.trim().toLowerCase();
  if (DISCUSSION_ASSISTANT_MODEL_ID_SET.has(lower)) {
    return lower;
  }
  return lower.replace(BAKED_EFFORT_SUFFIX_RE, '');
}

/**
 * Returns `true` strictly when `rawId` belongs to the 6-model Discussion backstage assistant pool
 * (`gpt-6.1-terra`, `gpt-6-luna`, `gemini-4-hydrogen`, `gemini-4-neon`, `claude-sonnet-5-5`,
 * `claude-haiku-5-5`) and matches `provider` when supplied.
 */
export function isAllowedDiscussionAssistantModel(
  rawId: string,
  provider?: ModelProviderFamilyTab,
): boolean {
  const baseId = normalizeAssistantBaseId(rawId);
  if (!DISCUSSION_ASSISTANT_MODEL_ID_SET.has(baseId)) {
    return false;
  }
  if (provider === undefined) {
    return true;
  }
  const matched = DISCUSSION_ASSISTANT_MODELS.find((model) => model.id === baseId);
  return matched !== undefined && matched.provider === provider;
}

/**
 * Picks the default Discussion backstage assistant model (`gpt-6.1-terra`), falling back to the
 * first usable model in the 6-model pool when `gpt-6.1-terra` is unavailable.
 */
export function resolveDefaultDiscussionAssistantModel(
  availabilityMap?: ReadonlyMap<string, { readonly usable: boolean }>,
): BenchmarkModelSpec {
  if (availabilityMap === undefined) {
    return DEFAULT_DISCUSSION_ASSISTANT_MODEL;
  }
  if (availabilityMap.get(DEFAULT_DISCUSSION_ASSISTANT_MODEL.id)?.usable !== false) {
    return DEFAULT_DISCUSSION_ASSISTANT_MODEL;
  }
  return (
    DISCUSSION_ASSISTANT_MODELS.find((model) => availabilityMap.get(model.id)?.usable !== false) ??
    DEFAULT_DISCUSSION_ASSISTANT_MODEL
  );
}

export function formatNativeEffectTitle(effect: string): string {
  return MODEL_CATALOG.effectTitles[effect] ?? effect;
}

export function findBenchmarkModelByIdOrName(
  rawId: string,
  providerHint?: ModelProviderFamilyTab,
): BenchmarkModelSpec | undefined {
  const canonicalId = canonicalizeBenchmarkModelId(rawId, providerHint);
  if (providerHint !== undefined) {
    const providerMatch = BENCHMARK_MODELS.find(
      (item) => item.provider === providerHint && (item.id === canonicalId || item.displayName === rawId),
    );
    if (providerMatch !== undefined) {
      return providerMatch;
    }
  }
  return BENCHMARK_MODELS.find((item) => item.id === canonicalId || item.displayName === rawId);
}

/**
 * Resolves a persisted model ID or display name into an active catalog entry, gracefully
 * migrating retired models (`gpt-5.6-sol`/`gpt-6-sol` -> `gpt-6.1-sol`,
 * `gpt-5.6-terra` -> `gpt-6.1-terra`, `gemini-3.8-flash*` -> `gemini-4-argon`).
 */
export function resolveMigratedBenchmarkModel(
  rawId: string,
  providerHint?: ModelProviderFamilyTab,
): BenchmarkModelSpec | undefined {
  const migratedId = migrateRetiredBenchmarkModelId(rawId, providerHint);
  return findBenchmarkModelByIdOrName(migratedId, providerHint);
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
): boolean {
  if (excludedModelIds === undefined || excludedModelIds.length === 0) {
    return false;
  }
  const candidate = canonicalizeBenchmarkModelId(modelId).trim().toLowerCase();
  if (candidate.length === 0) {
    return true;
  }
  const candidateWithoutProvider = candidate.replace(/^(?:agy|claude)\//, '');
  return excludedModelIds.some((raw) => {
    const excluded = canonicalizeBenchmarkModelId(raw).trim().toLowerCase();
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
