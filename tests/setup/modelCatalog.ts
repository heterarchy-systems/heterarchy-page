import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { env } from 'node:process';
import { fileURLToPath } from 'node:url';
import { parse as parseToml } from 'smol-toml';
import { beforeEach } from 'vitest';
import {
  WireDecodeError,
  expectArray,
  expectNonEmptyString,
  expectOptionalField,
  expectRecord,
  requireField,
} from '../../src/shared/decode';
import {
  decodeModelCatalogResponse,
  hydrateModelCatalog,
  type ModelCatalogConfig,
} from '../../src/renderer/config/modelCatalog';

const SETUP_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_CATALOG_TOML_PATH = resolve(
  SETUP_DIR,
  '../../../heterarchy-orchestration/config/models.toml',
);

const ALLOWED_ROOT_KEYS: ReadonlySet<string> = new Set([
  'schema_version',
  'catalog_version',
  'default_model_id',
  'default_discussion_assistant_model_id',
  'default_switch_cooldown_seconds',
  'max_switch_cooldown_seconds',
  'max_auto_switches_per_turn',
  'discussion_assistant_model_ids',
  'discussion_seat_defaults',
  'effects',
  'models',
  'lanes',
]);

const ALLOWED_SEAT_DEFAULT_KEYS: ReadonlySet<string> = new Set(['a', 'moderator', 'b']);

const ALLOWED_EFFECT_ENTRY_KEYS: ReadonlySet<string> = new Set(['title', 'runner_effort']);

const ALLOWED_MODEL_KEYS: ReadonlySet<string> = new Set([
  'id',
  'provider',
  'display_name',
  'supports_fast_mode',
  'strength_label',
  'effects',
  'default_effect',
  'fallback_chain',
  'min_switch_cooldown_seconds',
  'role_affinity',
  'recommended_effects',
]);

const ALLOWED_ROLE_KEYS: ReadonlySet<string> = new Set([
  'coordinator',
  'leader_candidate',
  'worker',
  'verifier',
  'researcher',
  'reviewer',
  'synthesizer',
]);

function assertNoUnknownKeys(
  record: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  path: string,
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      throw new WireDecodeError(`${path}.${key}`, `unknown TOML field "${key}"`);
    }
  }
}

function mapEffectsTableToWire(
  value: unknown,
  path: string,
): {
  readonly effectTitles: Record<string, string>;
  readonly effectRunnerEfforts: Record<string, string>;
} {
  const table = expectRecord(value, path);
  const effectTitles: Record<string, string> = {};
  const effectRunnerEfforts: Record<string, string> = {};
  for (const [rawKey, rawEntry] of Object.entries(table)) {
    const key = rawKey.trim();
    if (key.length === 0) {
      throw new WireDecodeError(path, 'effect key must be non-empty');
    }
    const entryPath = `${path}.${key}`;
    const entry = expectRecord(rawEntry, entryPath);
    assertNoUnknownKeys(entry, ALLOWED_EFFECT_ENTRY_KEYS, entryPath);
    const title = expectNonEmptyString(
      requireField(entry, 'title', entryPath),
      `${entryPath}.title`,
    );
    const runnerEffort =
      expectOptionalField(entry, 'runner_effort', entryPath, expectNonEmptyString) ?? key;
    effectTitles[key] = title;
    effectRunnerEfforts[key] = runnerEffort;
  }
  return { effectTitles, effectRunnerEfforts };
}

function mapSeatDefaultsToWire(value: unknown, path: string): Record<string, unknown> {
  const record = expectRecord(value, path);
  assertNoUnknownKeys(record, ALLOWED_SEAT_DEFAULT_KEYS, path);
  return {
    a: requireField(record, 'a', path),
    moderator: requireField(record, 'moderator', path),
    b: requireField(record, 'b', path),
  };
}

function mapRoleMapToWire(value: unknown, path: string): Record<string, unknown> {
  const record = expectRecord(value, path);
  assertNoUnknownKeys(record, ALLOWED_ROLE_KEYS, path);
  return {
    COORDINATOR: requireField(record, 'coordinator', path),
    LEADER_CANDIDATE: requireField(record, 'leader_candidate', path),
    WORKER: requireField(record, 'worker', path),
    VERIFIER: requireField(record, 'verifier', path),
    ...(Object.hasOwn(record, 'researcher') ? { RESEARCHER: record.researcher } : {}),
    ...(Object.hasOwn(record, 'reviewer') ? { REVIEWER: record.reviewer } : {}),
    ...(Object.hasOwn(record, 'synthesizer') ? { SYNTHESIZER: record.synthesizer } : {}),
  };
}

function mapModelEntryToWire(value: unknown, path: string): Record<string, unknown> {
  const record = expectRecord(value, path);
  assertNoUnknownKeys(record, ALLOWED_MODEL_KEYS, path);
  return {
    id: requireField(record, 'id', path),
    provider: requireField(record, 'provider', path),
    displayName: requireField(record, 'display_name', path),
    supportsFastMode: requireField(record, 'supports_fast_mode', path),
    strengthLabel: requireField(record, 'strength_label', path),
    effects: requireField(record, 'effects', path),
    defaultEffect: requireField(record, 'default_effect', path),
    roleAffinity: mapRoleMapToWire(
      requireField(record, 'role_affinity', path),
      `${path}.role_affinity`,
    ),
    recommendedEffects: mapRoleMapToWire(
      requireField(record, 'recommended_effects', path),
      `${path}.recommended_effects`,
    ),
  };
}

/**
 * Converts a parsed `config/models.toml` document (`smol-toml` output) into the exact
 * `GET /v1/model-catalog` wire JSON shape accepted by `decodeModelCatalogResponse`.
 */
export function mapModelsTomlToWirePayload(
  rawToml: unknown,
  path = 'models.toml',
): Record<string, unknown> {
  const record = expectRecord(rawToml, path);
  assertNoUnknownKeys(record, ALLOWED_ROOT_KEYS, path);
  const { effectTitles, effectRunnerEfforts } = mapEffectsTableToWire(
    requireField(record, 'effects', path),
    `${path}.effects`,
  );
  const rawModels = expectArray(requireField(record, 'models', path), `${path}.models`);
  const models: Record<string, unknown>[] = [];
  for (let idx = 0; idx < rawModels.length; idx += 1) {
    models.push(mapModelEntryToWire(rawModels[idx], `${path}.models[${String(idx)}]`));
  }
  return {
    schemaVersion: requireField(record, 'schema_version', path),
    catalogVersion: requireField(record, 'catalog_version', path),
    defaultModelId: requireField(record, 'default_model_id', path),
    defaultDiscussionAssistantModelId: requireField(
      record,
      'default_discussion_assistant_model_id',
      path,
    ),
    discussionAssistantModelIds: requireField(record, 'discussion_assistant_model_ids', path),
    discussionSeatDefaults: mapSeatDefaultsToWire(
      requireField(record, 'discussion_seat_defaults', path),
      `${path}.discussion_seat_defaults`,
    ),
    effectTitles,
    effectRunnerEfforts,
    models,
  };
}

export function resolveModelCatalogTomlPath(): string {
  const override = env.HETERARCHY_MODEL_CATALOG_PATH?.trim();
  return override !== undefined && override.length > 0 ? override : DEFAULT_CATALOG_TOML_PATH;
}

export function loadCanonicalModelCatalogWirePayload(): Record<string, unknown> {
  const catalogPath = resolveModelCatalogTomlPath();
  if (!existsSync(catalogPath)) {
    throw new Error(
      `Model catalog SSOT TOML not found at "${catalogPath}". ` +
        'Ensure sibling heterarchy-orchestration/config/models.toml exists or set HETERARCHY_MODEL_CATALOG_PATH.',
    );
  }
  const text = readFileSync(catalogPath, 'utf8');
  const parsed: unknown = parseToml(text);
  return mapModelsTomlToWirePayload(parsed, catalogPath);
}

const CANONICAL_MODEL_CATALOG: ModelCatalogConfig = decodeModelCatalogResponse(
  loadCanonicalModelCatalogWirePayload(),
  resolveModelCatalogTomlPath(),
);

export function getCanonicalModelCatalogConfig(): ModelCatalogConfig {
  return CANONICAL_MODEL_CATALOG;
}

hydrateModelCatalog(CANONICAL_MODEL_CATALOG);

beforeEach(() => {
  hydrateModelCatalog(CANONICAL_MODEL_CATALOG);
});
