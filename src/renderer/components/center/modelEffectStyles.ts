import { BENCHMARK_MODELS, type ModelProviderFamilyTab } from '../../config/modelCatalog';

export type MaxEffectVariant = 'claude' | 'codex' | null;

export function resolveProviderForModelId(
  modelId: string | undefined,
): ModelProviderFamilyTab | undefined {
  if (modelId === undefined || modelId.length === 0) {
    return undefined;
  }
  const matched = BENCHMARK_MODELS.find((item) => item.id === modelId);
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
): string {
  if (maxVariant === 'claude') {
    return 'border-[var(--claude-orange)]/60';
  }
  if (isUltraActive || maxVariant === 'codex') {
    return 'border-[var(--full-access-purple)]/60';
  }
  if (isExtraActive) {
    return 'border-[var(--link)]/60';
  }
  return 'border-[var(--border)]';
}

export function resolveEffectChipClass(
  eff: string,
  active: boolean,
  provider: ModelProviderFamilyTab,
): string {
  if (eff === 'ultra') {
    return active
      ? 'ultra-purple-text font-mono text-[11px] font-extrabold underline'
      : 'font-mono text-[11px] font-semibold text-[var(--full-access-purple)] hover:opacity-85';
  }
  if (eff === 'extra') {
    return active
      ? 'extra-neon-text font-mono text-[11px] font-extrabold underline'
      : 'font-mono text-[11px] font-semibold text-[var(--link)] hover:opacity-85';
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

export function resolveDiscussionEffectChipTone(
  eff: string,
  isSelected: boolean,
  provider: ModelProviderFamilyTab,
): string {
  const maxVariant = resolveMaxEffectVariant(eff, provider);
  if (isSelected) {
    return eff === 'ultra' || eff === 'extra' || maxVariant !== null
      ? 'effect-slider-fill font-bold text-[var(--card)]'
      : 'bg-[var(--debate-ink)] font-semibold text-[var(--card)]';
  }
  if (eff === 'ultra' || maxVariant === 'codex') {
    return 'font-semibold text-[var(--full-access-purple)] hover:bg-[var(--full-access-purple-soft)]';
  }
  if (maxVariant === 'claude') {
    return 'font-semibold text-[var(--claude-orange)] hover:bg-[var(--claude-orange-soft)]';
  }
  if (eff === 'extra') {
    return 'font-semibold text-[var(--link)] hover:bg-[var(--link-soft)]';
  }
  return 'font-medium text-[var(--debate-muted)] hover:bg-[var(--secondary)] hover:text-[var(--debate-ink)]';
}

export function resolveDiscussionSeatTriggerTone(
  selectedEffect: string,
  provider: ModelProviderFamilyTab,
): string {
  if (selectedEffect === 'ultra') {
    return 'ultra-trigger-pill';
  }
  if (selectedEffect === 'extra') {
    return 'extra-trigger-pill';
  }
  if (resolveMaxEffectVariant(selectedEffect, provider) !== null) {
    return 'max-trigger-pill';
  }
  return '';
}
