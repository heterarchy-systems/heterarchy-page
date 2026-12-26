import {
  getModelCatalogSnapshot,
  type ModelCatalogSnapshot,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';

export type MaxEffectVariant = 'claude' | 'codex' | null;
export type ExtraEffectVariant = 'helium' | 'quantum' | null;

const HELIUM_MODEL_RE = /^(?:agy\/)?gemini-(?:4-)?helium(?:[-:]|$)/i;

export function isHeliumModelId(modelId: string | undefined): boolean {
  return modelId !== undefined && HELIUM_MODEL_RE.test(modelId.trim());
}

export function resolveExtraEffectVariant(
  effect: string,
  modelId?: string,
): ExtraEffectVariant {
  if (effect !== 'extra') {
    return null;
  }
  return isHeliumModelId(modelId) ? 'helium' : 'quantum';
}

export function resolveProviderForModelId(
  modelId: string | undefined,
  catalog: ModelCatalogSnapshot = getModelCatalogSnapshot(),
): ModelProviderFamilyTab | undefined {
  if (modelId === undefined || modelId.length === 0) {
    return undefined;
  }
  const matched = catalog.modelsById.get(modelId);
  if (matched !== undefined) {
    return matched.provider;
  }
  const lower = modelId.toLowerCase();
  if (lower.startsWith('agy/')) {
    return 'agy';
  }
  if (lower.startsWith('claude-')) {
    return 'claude';
  }
  if (lower.startsWith('gpt-')) {
    return 'codex';
  }
  return undefined;
}

export function resolveMaxEffectVariant(
  effect: string,
  provider?: ModelProviderFamilyTab,
  modelId?: string,
): MaxEffectVariant {
  if (effect !== 'max') {
    return null;
  }
  const effectiveProvider = provider ?? resolveProviderForModelId(modelId);
  if (effectiveProvider === 'claude' || effectiveProvider === 'codex') {
    return effectiveProvider;
  }
  return null;
}

export function resolveEffectPopoverBorderClass(
  isUltraActive: boolean,
  isExtraActive: boolean,
  maxVariant: MaxEffectVariant,
  extraVariant?: ExtraEffectVariant,
): string {
  if (maxVariant === 'claude') {
    return 'border-[var(--claude-orange)]/60';
  }
  if (isUltraActive || maxVariant === 'codex') {
    return 'border-[var(--full-access-purple)]/60';
  }
  if (isExtraActive) {
    return extraVariant === 'helium'
      ? 'border-[var(--helium-rose)]/60'
      : 'border-[var(--link)]/60';
  }
  return 'border-[var(--border)]';
}

export function resolveEffectChipClass(
  eff: string,
  active: boolean,
  provider: ModelProviderFamilyTab,
  modelId?: string,
): string {
  if (eff === 'ultra') {
    return active
      ? 'ultra-purple-text font-mono text-[11px] font-extrabold underline'
      : 'font-mono text-[11px] font-semibold text-[var(--full-access-purple)] hover:opacity-85';
  }
  if (eff === 'extra') {
    if (active) {
      return 'extra-neon-text font-mono text-[11px] font-extrabold underline';
    }
    const accentClass = isHeliumModelId(modelId)
      ? 'text-[var(--helium-rose)]'
      : 'text-[var(--link)]';
    return `font-mono text-[11px] font-semibold ${accentClass} hover:opacity-85`;
  }
  if (eff === 'max' && provider === 'claude') {
    return active
      ? 'max-orange-text font-mono text-[11px] font-extrabold underline'
      : 'font-mono text-[11px] font-semibold text-[var(--claude-orange)] hover:opacity-85';
  }
  if (eff === 'max' && provider === 'codex') {
    return active
      ? 'ultra-purple-text font-mono text-[11px] font-extrabold underline'
      : 'font-mono text-[11px] font-semibold text-[var(--full-access-purple)] hover:opacity-85';
  }
  return active
    ? 'font-mono text-[11px] font-bold text-[var(--foreground)] underline'
    : 'font-mono text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]';
}
