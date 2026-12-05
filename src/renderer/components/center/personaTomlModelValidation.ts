import {
  findBenchmarkModelByIdOrName,
  formatNativeEffectTitle,
  isRetiredBenchmarkModelId,
  type BenchmarkModelSpec,
  type ModelCatalogSnapshot,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import type { enDiscussionSetup } from '../../i18n/resources/en/discussionSetup';
import { unescapeTomlBasicString } from './personaTomlLineScanner';

/** Translatable validator message: the caller renders it with `t(message.key, { replace: message.params })`. */
export interface PersonaTomlMessage {
  readonly key: `discussionSetup.toml.${keyof typeof enDiscussionSetup.toml}`;
  readonly params: Readonly<Record<string, string>>;
}

const PROVIDER_BY_NAME: Readonly<Record<string, ModelProviderFamilyTab>> = {
  codex: 'codex',
  agy: 'agy',
  claude: 'claude',
};

export function tomlMessage(
  name: keyof typeof enDiscussionSetup.toml,
  params: Readonly<Record<string, string>> = {},
): PersonaTomlMessage {
  return { key: `discussionSetup.toml.${name}`, params };
}

export function unquoteScalar(
  raw: string,
  fieldName: string,
): { readonly value: string } | { readonly error: PersonaTomlMessage } {
  if (
    (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2) ||
    (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2)
  ) {
    const inner = raw.slice(1, -1);
    return { value: raw.startsWith('"') ? unescapeTomlBasicString(inner).trim() : inner.trim() };
  }
  return { error: tomlMessage('mustBeQuoted', { field: fieldName }) };
}

export function readOptionalBoundedScalar(
  fields: ReadonlyMap<string, string>,
  key: string,
  maxLength: number,
): { readonly value: string | null } | { readonly error: PersonaTomlMessage } {
  const raw = fields.get(key);
  if (raw === undefined) {
    return { value: null };
  }
  const parsed = unquoteScalar(raw, key);
  if ('error' in parsed) {
    return parsed;
  }
  if (parsed.value.length === 0 || parsed.value.length > maxLength) {
    return { error: tomlMessage('lengthRange', { key, max: String(maxLength) }) };
  }
  return { value: parsed.value };
}

function parseProviderHint(raw: string | null): ModelProviderFamilyTab | undefined {
  if (raw === null) {
    return undefined;
  }
  const lower = raw.toLowerCase();
  return Object.hasOwn(PROVIDER_BY_NAME, lower) ? PROVIDER_BY_NAME[lower] : undefined;
}

function validateCatalogEffect(
  rawEffect: string,
  resolvedModel: BenchmarkModelSpec | undefined,
  catalog: ModelCatalogSnapshot,
): PersonaTomlMessage | null {
  if (!catalog.loaded) {
    return tomlMessage('bindingCatalogUnavailable');
  }
  const normalized = rawEffect.toLowerCase();
  if (!Object.hasOwn(catalog.effectTitles, normalized)) {
    return tomlMessage('bindingInvalidEffect');
  }
  if (resolvedModel !== undefined && !resolvedModel.effects.includes(normalized)) {
    return tomlMessage('bindingInvalidEffect');
  }
  return null;
}

function validateDirectModelSpec(
  defaultModel: string,
  defaultProvider: string | null,
  defaultEffect: string | null,
  catalog: ModelCatalogSnapshot,
): { readonly bindingSummary: PersonaTomlMessage } | { readonly error: PersonaTomlMessage } {
  if (isRetiredBenchmarkModelId(defaultModel)) {
    return { error: tomlMessage('bindingRetiredModel', { model: defaultModel }) };
  }
  const matched = findBenchmarkModelByIdOrName(defaultModel, undefined, catalog);
  if (defaultProvider !== null && matched !== undefined && matched.provider !== defaultProvider) {
    return {
      error: tomlMessage('bindingProviderMismatch', {
        model: defaultModel,
        provider: defaultProvider,
      }),
    };
  }
  if (defaultEffect !== null) {
    const effectError = validateCatalogEffect(defaultEffect, matched, catalog);
    if (effectError !== null) {
      return { error: effectError };
    }
  }
  const model = matched?.displayName ?? defaultModel;
  return {
    bindingSummary:
      defaultEffect !== null
        ? tomlMessage('bindingModelWithEffect', {
            model,
            effect: formatNativeEffectTitle(defaultEffect.toLowerCase(), catalog),
          })
        : tomlMessage('bindingModel', { model }),
  };
}

export function validateDefaultModelBinding(
  root: ReadonlyMap<string, string>,
  catalog: ModelCatalogSnapshot,
): { readonly bindingSummary: PersonaTomlMessage | null } | { readonly error: PersonaTomlMessage } {
  const profileRes = readOptionalBoundedScalar(root, 'default_profile', 128);
  if ('error' in profileRes) return profileRes;
  const providerRes = readOptionalBoundedScalar(root, 'default_provider', 32);
  if ('error' in providerRes) return providerRes;
  const modelRes = readOptionalBoundedScalar(root, 'default_model', 128);
  if ('error' in modelRes) return modelRes;
  const effectRes = readOptionalBoundedScalar(root, 'default_effect', 64);
  if ('error' in effectRes) return effectRes;

  const defaultProfile = profileRes.value;
  const defaultProvider = providerRes.value;
  const defaultModel = modelRes.value;
  const defaultEffect = effectRes.value;

  if (defaultProfile !== null && defaultModel !== null) {
    return { error: tomlMessage('bindingConflict') };
  }
  if ((defaultProvider !== null || defaultEffect !== null) && defaultModel === null) {
    return { error: tomlMessage('bindingOrphanMeta') };
  }
  if (defaultProvider !== null && !Object.hasOwn(PROVIDER_BY_NAME, defaultProvider)) {
    return { error: tomlMessage('bindingInvalidProvider') };
  }
  if (defaultModel !== null) {
    return validateDirectModelSpec(defaultModel, defaultProvider, defaultEffect, catalog);
  }
  return {
    bindingSummary:
      defaultProfile !== null ? tomlMessage('bindingProfile', { profile: defaultProfile }) : null,
  };
}

function validateSeatEffectField(
  seatConfig: ReadonlyMap<string, string>,
  keys: {
    readonly effectKey: 'effect' | 'assistant_effect';
    readonly modelKey: 'model_id' | 'assistant_model_id';
    readonly providerKey: 'provider' | 'assistant_provider';
  },
  catalog: ModelCatalogSnapshot,
): PersonaTomlMessage | null {
  const effectRes = readOptionalBoundedScalar(seatConfig, keys.effectKey, 64);
  if ('error' in effectRes) return effectRes.error;
  if (effectRes.value === null) return null;
  const modelRes = readOptionalBoundedScalar(seatConfig, keys.modelKey, 128);
  if ('error' in modelRes) return modelRes.error;
  const providerRes = readOptionalBoundedScalar(seatConfig, keys.providerKey, 32);
  if ('error' in providerRes) return providerRes.error;
  const matched =
    modelRes.value !== null
      ? findBenchmarkModelByIdOrName(modelRes.value, parseProviderHint(providerRes.value), catalog)
      : undefined;
  return validateCatalogEffect(effectRes.value, matched, catalog);
}

export function validateSeatConfigEffects(
  seatConfigs: readonly ReadonlyMap<string, string>[],
  catalog: ModelCatalogSnapshot,
): PersonaTomlMessage | null {
  for (const seatConfig of seatConfigs) {
    const seatErr = validateSeatEffectField(
      seatConfig,
      { effectKey: 'effect', modelKey: 'model_id', providerKey: 'provider' },
      catalog,
    );
    if (seatErr !== null) return seatErr;
    const assistantErr = validateSeatEffectField(
      seatConfig,
      {
        effectKey: 'assistant_effect',
        modelKey: 'assistant_model_id',
        providerKey: 'assistant_provider',
      },
      catalog,
    );
    if (assistantErr !== null) return assistantErr;
  }
  return null;
}
