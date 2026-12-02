import {
  DEFAULT_BENCHMARK_MODEL,
  findBenchmarkModelByIdOrName,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';

export type PersonaBindingMode = 'none' | 'profile' | 'model';

export interface PersonaTomlBindingState {
  readonly mode: PersonaBindingMode;
  readonly profileRef: string;
  readonly provider: ModelProviderFamilyTab;
  readonly modelId: string;
  readonly effect: string;
}

const DEFAULT_BINDING_KEY_RE =
  /^\s*(default_profile|default_provider|default_model|default_effect)\s*=\s*(.+)$/;

function unquoteTomlBindingValue(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1).replaceAll('\\"', '"').replaceAll('\\\\', '\\').trim();
  }
  return trimmed;
}

function escapeTomlBasicString(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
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
export function readPersonaBindingFromToml(tomlContent: string): PersonaTomlBindingState {
  const lines = tomlContent.replaceAll('\r\n', '\n').split('\n');
  let defaultProfile = '';
  let defaultProvider = '';
  let defaultModel = '';
  let defaultEffect = '';

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('[')) {
      break;
    }
    const match = DEFAULT_BINDING_KEY_RE.exec(line);
    if (match === null) {
      continue;
    }
    const key = match[1];
    const value = unquoteTomlBindingValue(match[2] ?? '');
    if (key === 'default_profile') defaultProfile = value;
    if (key === 'default_provider') defaultProvider = value;
    if (key === 'default_model') defaultModel = value;
    if (key === 'default_effect') defaultEffect = value;
  }

  if (defaultProfile.length > 0) {
    return {
      mode: 'profile',
      profileRef: defaultProfile,
      provider: DEFAULT_BENCHMARK_MODEL.provider,
      modelId: DEFAULT_BENCHMARK_MODEL.id,
      effect: DEFAULT_BENCHMARK_MODEL.defaultEffect,
    };
  }

  if (defaultModel.length > 0) {
    const providerHint =
      defaultProvider === 'codex' || defaultProvider === 'agy' || defaultProvider === 'claude'
        ? defaultProvider
        : undefined;
    const matched = findBenchmarkModelByIdOrName(defaultModel, providerHint);
    const resolvedModel = matched ?? DEFAULT_BENCHMARK_MODEL;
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
    provider: DEFAULT_BENCHMARK_MODEL.provider,
    modelId: DEFAULT_BENCHMARK_MODEL.id,
    effect: DEFAULT_BENCHMARK_MODEL.defaultEffect,
  };
}

/**
 * Synchronizes top-level `default_profile` OR `default_provider`/`default_model`/`default_effect`
 * lines in a persona TOML draft cleanly while preserving all other fields and `[seats]`.
 */
export function applyPersonaBindingToToml(
  tomlContent: string,
  binding: PersonaTomlBindingState,
): string {
  const normalized = tomlContent.replaceAll('\r\n', '\n');
  const rawLines = normalized.length > 0 ? normalized.split('\n') : [];
  const filteredLines: string[] = [];
  let seenSection = false;

  for (const line of rawLines) {
    if (line.trim().startsWith('[')) {
      seenSection = true;
    }
    if (!seenSection && DEFAULT_BINDING_KEY_RE.test(line)) {
      continue;
    }
    filteredLines.push(line);
  }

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

  if (bindingLines.length === 0) {
    return filteredLines.join('\n');
  }

  let insertIndex = filteredLines.length;
  for (let i = 0; i < filteredLines.length; i += 1) {
    const trimmed = (filteredLines[i] ?? '').trim();
    if (trimmed.startsWith('instructions') || trimmed.startsWith('[')) {
      insertIndex = i;
      break;
    }
  }

  const nextLines = [
    ...filteredLines.slice(0, insertIndex),
    ...bindingLines,
    ...filteredLines.slice(insertIndex),
  ];
  return nextLines.join('\n');
}
