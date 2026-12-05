import {
  findBenchmarkModelByIdOrName,
  getModelCatalogSnapshot,
  type ModelCatalogSnapshot,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import {
  escapeTomlBasicString,
  readTopLevelTomlValue,
  rewriteTopLevelTomlKeys,
  unquoteTomlString,
} from './personaTomlLineScanner';

export type PersonaBindingMode = 'none' | 'profile' | 'model';

export interface PersonaTomlBindingState {
  readonly mode: PersonaBindingMode;
  readonly profileRef: string;
  readonly provider: ModelProviderFamilyTab;
  readonly modelId: string;
  readonly effect: string;
}

const BINDING_KEYS: ReadonlySet<string> = new Set([
  'default_profile',
  'default_provider',
  'default_model',
  'default_effect',
]);
const BINDING_ANCHOR_KEYS: ReadonlySet<string> = new Set(['instructions']);

function readBindingValue(tomlContent: string, key: string): string {
  const raw = readTopLevelTomlValue(tomlContent, key);
  return raw === undefined ? '' : (unquoteTomlString(raw) ?? raw.trim());
}

function normalizeProviderOrDefault(
  raw: string | undefined,
  fallback: ModelProviderFamilyTab,
): ModelProviderFamilyTab {
  if (raw === 'codex' || raw === 'agy' || raw === 'claude') {
    return raw;
  }
  return fallback;
}

/**
 * Reads top-level `default_profile` or `default_provider`/`default_model`/`default_effect`
 * fields from a persona TOML draft.
 */
export function readPersonaBindingFromToml(
  tomlContent: string,
  catalog: ModelCatalogSnapshot = getModelCatalogSnapshot(),
): PersonaTomlBindingState {
  const defaultModelSpec = catalog.defaultModel;
  const defaultProfile = readBindingValue(tomlContent, 'default_profile');
  const defaultProvider = readBindingValue(tomlContent, 'default_provider');
  const defaultModel = readBindingValue(tomlContent, 'default_model');
  const defaultEffect = readBindingValue(tomlContent, 'default_effect');

  if (defaultProfile.length > 0) {
    return {
      mode: 'profile',
      profileRef: defaultProfile,
      provider: defaultModelSpec.provider,
      modelId: defaultModelSpec.id,
      effect: defaultModelSpec.defaultEffect,
    };
  }

  if (defaultModel.length > 0) {
    const providerHint =
      defaultProvider === 'codex' || defaultProvider === 'agy' || defaultProvider === 'claude'
        ? defaultProvider
        : undefined;
    const matched = findBenchmarkModelByIdOrName(defaultModel, providerHint, catalog);
    const resolvedModel = matched ?? defaultModelSpec;
    const provider = normalizeProviderOrDefault(defaultProvider, resolvedModel.provider);
    const effect =
      defaultEffect.length > 0 && resolvedModel.effects.includes(defaultEffect)
        ? defaultEffect
        : resolvedModel.defaultEffect;
    return {
      mode: 'model',
      profileRef: '',
      provider,
      modelId: matched?.id ?? defaultModel,
      effect,
    };
  }

  return {
    mode: 'none',
    profileRef: '',
    provider: defaultModelSpec.provider,
    modelId: defaultModelSpec.id,
    effect: defaultModelSpec.defaultEffect,
  };
}

/**
 * Synchronizes top-level `default_profile` OR `default_provider`/`default_model`/`default_effect`
 * lines in a persona TOML draft cleanly while preserving all other fields, multiline bodies and `[seats]`.
 */
export function applyPersonaBindingToToml(
  tomlContent: string,
  binding: PersonaTomlBindingState,
): string {
  const bindingLines: string[] = [];
  if (binding.mode === 'profile' && binding.profileRef.trim().length > 0) {
    bindingLines.push(`default_profile = "${escapeTomlBasicString(binding.profileRef.trim())}"`);
  } else if (binding.mode === 'model' && binding.modelId.trim().length > 0) {
    bindingLines.push(`default_provider = "${binding.provider}"`);
    bindingLines.push(`default_model = "${escapeTomlBasicString(binding.modelId.trim())}"`);
    if (binding.effect.trim().length > 0) {
      bindingLines.push(`default_effect = "${escapeTomlBasicString(binding.effect.trim())}"`);
    }
  }

  return rewriteTopLevelTomlKeys(tomlContent, BINDING_KEYS, bindingLines, BINDING_ANCHOR_KEYS);
}
