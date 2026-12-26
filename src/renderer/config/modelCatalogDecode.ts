import {
  WireDecodeError,
  createNullProtoRecord,
  decodeArray,
  expectBoolean,
  expectEnum,
  expectInteger,
  expectNonEmptyString,
  expectRecord,
  isForbiddenPrototypeKey,
  requireField,
} from '../../shared/decode';

export type ModelProviderFamilyTab = 'codex' | 'agy' | 'claude';

export type NativeRunnerEffort =
  | 'minimal'
  | 'low'
  | 'medium'
  | 'high'
  | 'xhigh'
  | 'max'
  | 'extra'
  | 'ultra'
  | 'flash';

export const NATIVE_RUNNER_EFFORTS: readonly NativeRunnerEffort[] = [
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
  'extra',
  'ultra',
  'flash',
];

export type ModelAffinityRole =
  | 'COORDINATOR'
  | 'RESEARCHER'
  | 'LEADER_CANDIDATE'
  | 'WORKER'
  | 'REVIEWER'
  | 'VERIFIER'
  | 'SYNTHESIZER';

export type BenchmarkModelRoleAffinity = Readonly<Record<ModelAffinityRole, number>>;

export type BenchmarkModelRoleEffects = Readonly<Record<ModelAffinityRole, string>>;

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

export interface DiscussionSeatDefaultsWire {
  readonly a: string;
  readonly moderator: string;
  readonly b: string;
}

export interface ModelCatalogConfig {
  readonly schemaVersion: 1;
  readonly catalogVersion: string;
  readonly defaultModelId: string;
  readonly defaultDiscussionAssistantModelId: string;
  readonly discussionAssistantModelIds: readonly string[];
  readonly discussionSeatDefaults: DiscussionSeatDefaultsWire;
  readonly effectTitles: Readonly<Record<string, string>>;
  readonly effectRunnerEfforts: Readonly<Record<string, string>>;
  readonly models: readonly BenchmarkModelSpec[];
}

export const BAKED_EFFORT_SUFFIX_RE = /-(?:low|medium|high|xhigh|max|extra)$/i;

const PROVIDER_FAMILIES: readonly ModelProviderFamilyTab[] = ['codex', 'agy', 'claude'];

const RETIRED_GPT5_MODEL_RE = /^gpt-5(?:[.\s-]|$)/i;
const RETIRED_GPT6_SOL_RE = /^gpt-6[\s-]+sol(?:[\s-]|$)/i;
const RETIRED_GEMINI_38_FLASH_RE = /^gemini[\s-]+3[.-]8[\s-]+flash(?:[\s-]|$)/i;
const RETIRED_GEMINI_4_ARGON_RE = /^gemini[\s-]+4[\s-]+argon(?:[\s-]|$)/i;

/**
 * Returns `true` for retired model identifiers/names (`gpt-5*` / `gpt-5.6*`, exact or
 * effort-suffixed `gpt-6-sol` [never `gpt-6.1-sol` / `gpt-6.2-sol`],
 * `gemini-3.8-flash*` / `gemini-3-8-flash*`, and `gemini-4-argon*`).
 */
export function isRetiredBenchmarkModelId(rawId: string): boolean {
  const trimmed = rawId.trim();
  if (trimmed.length === 0) {
    return false;
  }
  const normalized = trimmed
    .replace(/^(?:agy|claude)\//i, '')
    .replace(/:[^:\s]+$/, '')
    .trim();
  if (normalized.length === 0) {
    return false;
  }
  return (
    RETIRED_GPT5_MODEL_RE.test(normalized) ||
    RETIRED_GPT6_SOL_RE.test(normalized) ||
    RETIRED_GEMINI_38_FLASH_RE.test(normalized) ||
    RETIRED_GEMINI_4_ARGON_RE.test(normalized)
  );
}

function expectTrimmedNonEmptyString(value: unknown, path: string): string {
  const str = expectNonEmptyString(value, path).trim();
  if (str.length === 0) {
    throw new WireDecodeError(path, 'expected non-empty non-whitespace string');
  }
  return str;
}

function decodeUniqueStringList(value: unknown, path: string): readonly string[] {
  const items = decodeArray(value, path, (item, itemPath) =>
    expectTrimmedNonEmptyString(item, itemPath),
  );
  if (items.length === 0) {
    throw new WireDecodeError(path, 'must be a non-empty array');
  }
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item)) {
      throw new WireDecodeError(path, `duplicate entry "${item}"`);
    }
    seen.add(item);
  }
  return items;
}

function decodeOptionalRoleAffinity(
  record: Record<string, unknown>,
  role: 'RESEARCHER' | 'REVIEWER' | 'SYNTHESIZER',
  path: string,
  fallback: number,
  bounds: { readonly min: number; readonly max: number },
): number {
  if (!Object.hasOwn(record, role) || record[role] === undefined) {
    return fallback;
  }
  return expectInteger(record[role], `${path}.${role}`, bounds);
}

function decodeRoleAffinity(value: unknown, path: string): BenchmarkModelRoleAffinity {
  const record = expectRecord(value, path);
  const bounds = { min: 0, max: 100 } as const;
  const coordinator = expectInteger(
    requireField(record, 'COORDINATOR', path),
    `${path}.COORDINATOR`,
    bounds,
  );
  const leaderCandidate = expectInteger(
    requireField(record, 'LEADER_CANDIDATE', path),
    `${path}.LEADER_CANDIDATE`,
    bounds,
  );
  const worker = expectInteger(requireField(record, 'WORKER', path), `${path}.WORKER`, bounds);
  const verifier = expectInteger(
    requireField(record, 'VERIFIER', path),
    `${path}.VERIFIER`,
    bounds,
  );
  return {
    COORDINATOR: coordinator,
    RESEARCHER: decodeOptionalRoleAffinity(
      record,
      'RESEARCHER',
      path,
      Math.round((coordinator + verifier) / 2),
      bounds,
    ),
    LEADER_CANDIDATE: leaderCandidate,
    WORKER: worker,
    REVIEWER: decodeOptionalRoleAffinity(record, 'REVIEWER', path, verifier, bounds),
    VERIFIER: verifier,
    SYNTHESIZER: decodeOptionalRoleAffinity(record, 'SYNTHESIZER', path, coordinator, bounds),
  };
}

function decodeRoleEffect(
  record: Record<string, unknown>,
  role: ModelAffinityRole,
  path: string,
  validEffects: ReadonlySet<string>,
): string {
  const rolePath = `${path}.${role}`;
  const effect = expectTrimmedNonEmptyString(requireField(record, role, path), rolePath);
  if (!validEffects.has(effect)) {
    throw new WireDecodeError(rolePath, `effect "${effect}" is not declared in model effects`);
  }
  return effect;
}

function decodeOptionalRoleEffect(
  record: Record<string, unknown>,
  role: 'RESEARCHER' | 'REVIEWER' | 'SYNTHESIZER',
  path: string,
  validEffects: ReadonlySet<string>,
  fallback: string,
): string {
  if (!Object.hasOwn(record, role) || record[role] === undefined) {
    return fallback;
  }
  return decodeRoleEffect(record, role, path, validEffects);
}

function decodeRecommendedEffects(
  value: unknown,
  path: string,
  validEffects: ReadonlySet<string>,
): BenchmarkModelRoleEffects {
  const record = expectRecord(value, path);
  const coordinator = decodeRoleEffect(record, 'COORDINATOR', path, validEffects);
  const leaderCandidate = decodeRoleEffect(record, 'LEADER_CANDIDATE', path, validEffects);
  const worker = decodeRoleEffect(record, 'WORKER', path, validEffects);
  const verifier = decodeRoleEffect(record, 'VERIFIER', path, validEffects);
  return {
    COORDINATOR: coordinator,
    RESEARCHER: decodeOptionalRoleEffect(record, 'RESEARCHER', path, validEffects, coordinator),
    LEADER_CANDIDATE: leaderCandidate,
    WORKER: worker,
    REVIEWER: decodeOptionalRoleEffect(record, 'REVIEWER', path, validEffects, verifier),
    VERIFIER: verifier,
    SYNTHESIZER: decodeOptionalRoleEffect(record, 'SYNTHESIZER', path, validEffects, coordinator),
  };
}

function assertActiveCatalogModelId(
  id: string,
  provider: ModelProviderFamilyTab,
  effects: readonly string[],
  idPath: string,
): void {
  if (isRetiredBenchmarkModelId(id)) {
    throw new WireDecodeError(idPath, `Retired model id "${id}" cannot be registered`);
  }
  if (
    (provider === 'agy' || provider === 'claude') &&
    effects.length > 1 &&
    BAKED_EFFORT_SUFFIX_RE.test(id)
  ) {
    throw new WireDecodeError(
      idPath,
      `Invalid ${provider.toUpperCase()} model id "${id}": model id must not bake an effort suffix when multiple effects are configured`,
    );
  }
}

function decodeBenchmarkModelSpec(
  value: unknown,
  path: string,
  effectTitles: Readonly<Record<string, string>>,
): BenchmarkModelSpec {
  const record = expectRecord(value, path);
  const id = expectTrimmedNonEmptyString(requireField(record, 'id', path), `${path}.id`);
  const provider = expectEnum(
    requireField(record, 'provider', path),
    `${path}.provider`,
    PROVIDER_FAMILIES,
  );
  const displayName = expectTrimmedNonEmptyString(
    requireField(record, 'displayName', path),
    `${path}.displayName`,
  );
  const supportsFastMode = expectBoolean(
    requireField(record, 'supportsFastMode', path),
    `${path}.supportsFastMode`,
  );
  const strengthLabel = expectTrimmedNonEmptyString(
    requireField(record, 'strengthLabel', path),
    `${path}.strengthLabel`,
  );
  const effects = decodeUniqueStringList(requireField(record, 'effects', path), `${path}.effects`);
  assertActiveCatalogModelId(id, provider, effects, `${path}.id`);
  const effectSet = new Set(effects);
  for (const effect of effects) {
    if (!Object.hasOwn(effectTitles, effect)) {
      throw new WireDecodeError(
        `${path}.effects`,
        `effect "${effect}" is missing from effectTitles`,
      );
    }
  }
  const defaultEffect = expectTrimmedNonEmptyString(
    requireField(record, 'defaultEffect', path),
    `${path}.defaultEffect`,
  );
  if (!effectSet.has(defaultEffect)) {
    throw new WireDecodeError(
      `${path}.defaultEffect`,
      `Invalid defaultEffect "${defaultEffect}" for model "${id}": must be included in effects`,
    );
  }
  const roleAffinity = decodeRoleAffinity(
    requireField(record, 'roleAffinity', path),
    `${path}.roleAffinity`,
  );
  const recommendedEffects = decodeRecommendedEffects(
    requireField(record, 'recommendedEffects', path),
    `${path}.recommendedEffects`,
    effectSet,
  );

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

function decodeEffectTitles(value: unknown, path: string): Readonly<Record<string, string>> {
  const record = expectRecord(value, path);
  const entries = Object.entries(record);
  if (entries.length === 0) {
    throw new WireDecodeError(path, 'effectTitles must be a non-empty object');
  }
  const titles = createNullProtoRecord<string>();
  for (const [rawKey, rawVal] of entries) {
    const key = rawKey.trim();
    if (key.length === 0) {
      throw new WireDecodeError(path, 'effectTitles key must be non-empty');
    }
    if (isForbiddenPrototypeKey(key)) {
      throw new WireDecodeError(`${path}.${key}`, `forbidden effectTitles key "${key}"`);
    }
    if (Object.hasOwn(titles, key)) {
      throw new WireDecodeError(`${path}.${key}`, `duplicate effectTitles key "${key}"`);
    }
    titles[key] = expectTrimmedNonEmptyString(rawVal, `${path}.${key}`);
  }
  return titles;
}

function decodeEffectRunnerEfforts(
  value: unknown,
  path: string,
  effectTitles: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> {
  const record = expectRecord(value, path);
  const entries = Object.entries(record);
  if (entries.length === 0) {
    throw new WireDecodeError(path, 'effectRunnerEfforts must be a non-empty object');
  }
  const efforts = createNullProtoRecord<string>();
  for (const [rawKey, rawVal] of entries) {
    const key = rawKey.trim();
    if (key.length === 0) {
      throw new WireDecodeError(path, 'effectRunnerEfforts key must be non-empty');
    }
    if (isForbiddenPrototypeKey(key)) {
      throw new WireDecodeError(`${path}.${key}`, `forbidden effectRunnerEfforts key "${key}"`);
    }
    if (!Object.hasOwn(effectTitles, key)) {
      throw new WireDecodeError(
        `${path}.${key}`,
        `unknown effect "${key}" in effectRunnerEfforts is missing from effectTitles`,
      );
    }
    if (Object.hasOwn(efforts, key)) {
      throw new WireDecodeError(`${path}.${key}`, `duplicate effectRunnerEfforts key "${key}"`);
    }
    efforts[key] = expectEnum(rawVal, `${path}.${key}`, NATIVE_RUNNER_EFFORTS);
  }
  for (const effectKey of Object.keys(effectTitles)) {
    if (!Object.hasOwn(efforts, effectKey)) {
      throw new WireDecodeError(
        `${path}.${effectKey}`,
        `effect "${effectKey}" is missing from effectRunnerEfforts`,
      );
    }
  }
  return efforts;
}

function decodeDiscussionSeatDefaults(value: unknown, path: string): DiscussionSeatDefaultsWire {
  const record = expectRecord(value, path);
  return {
    a: expectTrimmedNonEmptyString(requireField(record, 'a', path), `${path}.a`),
    moderator: expectTrimmedNonEmptyString(
      requireField(record, 'moderator', path),
      `${path}.moderator`,
    ),
    b: expectTrimmedNonEmptyString(requireField(record, 'b', path), `${path}.b`),
  };
}

function requireModelIdExists(
  modelsById: ReadonlyMap<string, BenchmarkModelSpec>,
  modelId: string,
  path: string,
): void {
  if (!modelsById.has(modelId)) {
    throw new WireDecodeError(path, `unknown model id "${modelId}" not present in models`);
  }
}

function validateCatalogCrossReferences(config: ModelCatalogConfig, path: string): void {
  const modelsById = new Map<string, BenchmarkModelSpec>();
  for (let idx = 0; idx < config.models.length; idx += 1) {
    const model = config.models[idx];
    if (model === undefined) {
      continue;
    }
    if (modelsById.has(model.id)) {
      throw new WireDecodeError(
        `${path}.models[${String(idx)}].id`,
        `duplicate model id "${model.id}"`,
      );
    }
    modelsById.set(model.id, model);
  }
  requireModelIdExists(modelsById, config.defaultModelId, `${path}.defaultModelId`);
  requireModelIdExists(
    modelsById,
    config.defaultDiscussionAssistantModelId,
    `${path}.defaultDiscussionAssistantModelId`,
  );
  for (let idx = 0; idx < config.discussionAssistantModelIds.length; idx += 1) {
    const assistantId = config.discussionAssistantModelIds[idx];
    if (assistantId !== undefined) {
      requireModelIdExists(
        modelsById,
        assistantId,
        `${path}.discussionAssistantModelIds[${String(idx)}]`,
      );
    }
  }
  if (!config.discussionAssistantModelIds.includes(config.defaultDiscussionAssistantModelId)) {
    throw new WireDecodeError(
      `${path}.defaultDiscussionAssistantModelId`,
      `defaultDiscussionAssistantModelId "${config.defaultDiscussionAssistantModelId}" must be in discussionAssistantModelIds`,
    );
  }
  requireModelIdExists(
    modelsById,
    config.discussionSeatDefaults.a,
    `${path}.discussionSeatDefaults.a`,
  );
  requireModelIdExists(
    modelsById,
    config.discussionSeatDefaults.moderator,
    `${path}.discussionSeatDefaults.moderator`,
  );
  requireModelIdExists(
    modelsById,
    config.discussionSeatDefaults.b,
    `${path}.discussionSeatDefaults.b`,
  );
}

/**
 * Strictly decodes and validates `GET /diagnostics/console/model-catalog` wire JSON.
 * Fails closed on any schema violation, retired model ID, baked multi-effect effort suffix,
 * missing effect title, or broken cross-reference.
 */
export function decodeModelCatalogResponse(raw: unknown, path = 'modelCatalog'): ModelCatalogConfig {
  const record = expectRecord(raw, path);
  const schemaVersion = expectInteger(
    requireField(record, 'schemaVersion', path),
    `${path}.schemaVersion`,
  );
  if (schemaVersion !== 1) {
    throw new WireDecodeError(
      `${path}.schemaVersion`,
      `unsupported schemaVersion ${String(schemaVersion)}, expected 1`,
    );
  }
  const catalogVersion = expectTrimmedNonEmptyString(
    requireField(record, 'catalogVersion', path),
    `${path}.catalogVersion`,
  );
  const defaultModelId = expectTrimmedNonEmptyString(
    requireField(record, 'defaultModelId', path),
    `${path}.defaultModelId`,
  );
  const defaultDiscussionAssistantModelId = expectTrimmedNonEmptyString(
    requireField(record, 'defaultDiscussionAssistantModelId', path),
    `${path}.defaultDiscussionAssistantModelId`,
  );
  const discussionAssistantModelIds = decodeUniqueStringList(
    requireField(record, 'discussionAssistantModelIds', path),
    `${path}.discussionAssistantModelIds`,
  );
  const discussionSeatDefaults = decodeDiscussionSeatDefaults(
    requireField(record, 'discussionSeatDefaults', path),
    `${path}.discussionSeatDefaults`,
  );
  const effectTitles = decodeEffectTitles(
    requireField(record, 'effectTitles', path),
    `${path}.effectTitles`,
  );
  const models = decodeArray(
    requireField(record, 'models', path),
    `${path}.models`,
    (item, itemPath) => decodeBenchmarkModelSpec(item, itemPath, effectTitles),
  );
  if (models.length === 0) {
    throw new WireDecodeError(`${path}.models`, 'models must be a non-empty array');
  }
  const effectRunnerEfforts = decodeEffectRunnerEfforts(
    requireField(record, 'effectRunnerEfforts', path),
    `${path}.effectRunnerEfforts`,
    effectTitles,
  );
  const config: ModelCatalogConfig = {
    schemaVersion: 1,
    catalogVersion,
    defaultModelId,
    defaultDiscussionAssistantModelId,
    discussionAssistantModelIds,
    discussionSeatDefaults,
    effectTitles,
    effectRunnerEfforts,
    models,
  };
  validateCatalogCrossReferences(config, path);
  return config;
}
