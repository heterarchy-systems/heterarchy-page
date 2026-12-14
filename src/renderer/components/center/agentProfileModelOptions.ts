import {
  formatNativeEffectTitle,
  type BenchmarkModelSpec,
  type ModelCatalogSnapshot,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';

export const CUSTOM_MODEL_OPTION = 'custom';
export const STANDARD_REASONING_TIERS: readonly string[] = [
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
];

export interface ProviderModelGroup {
  readonly provider: ModelProviderFamilyTab;
  readonly label: string;
  readonly models: readonly BenchmarkModelSpec[];
}

interface ResolvedModelReasoningState {
  readonly hasCatalogModels: boolean;
  readonly reasoningOptions: readonly string[];
  readonly effectiveReasoning: string;
}

const PROVIDER_LABELS: Readonly<Record<ModelProviderFamilyTab, string>> = {
  codex: 'Codex',
  agy: 'AGY',
  claude: 'Claude',
};

const PROVIDER_ORDER: readonly ModelProviderFamilyTab[] = ['codex', 'agy', 'claude'];

export function formatCatalogModelOptionLabel(model: BenchmarkModelSpec): string {
  const providerLabel = PROVIDER_LABELS[model.provider];
  const trailingTag = ` (${providerLabel})`;
  const baseName = model.displayName.endsWith(trailingTag)
    ? model.displayName.slice(0, -trailingTag.length)
    : model.displayName;
  return `${baseName} (${model.id} · ${providerLabel})`;
}

export function formatReasoningOptionLabel(
  tier: string,
  catalog: ModelCatalogSnapshot,
): string {
  const title = formatNativeEffectTitle(tier, catalog);
  return title.toLowerCase() === tier.toLowerCase() ? title : `${title} (${tier})`;
}

export function groupCatalogModelsByProvider(
  models: readonly BenchmarkModelSpec[],
): readonly ProviderModelGroup[] {
  return PROVIDER_ORDER.map((provider) => ({
    provider,
    label: PROVIDER_LABELS[provider],
    models: models.filter((model) => model.provider === provider),
  })).filter((group) => group.models.length > 0);
}

export function resolveModelReasoningState(
  catalog: ModelCatalogSnapshot,
  modelSelection: string,
  preferredReasoning: string,
): ResolvedModelReasoningState {
  const hasCatalogModels = catalog.models.length > 0;
  if (!hasCatalogModels) {
    return {
      hasCatalogModels: false,
      reasoningOptions: STANDARD_REASONING_TIERS,
      effectiveReasoning: preferredReasoning,
    };
  }
  const selectedModel =
    modelSelection.length > 0 && modelSelection !== CUSTOM_MODEL_OPTION
      ? catalog.modelsById.get(modelSelection)
      : undefined;
  const reasoningOptions =
    selectedModel !== undefined && selectedModel.effects.length > 0
      ? selectedModel.effects
      : STANDARD_REASONING_TIERS;
  const effectiveReasoning =
    preferredReasoning.length === 0 || reasoningOptions.includes(preferredReasoning)
      ? preferredReasoning
      : '';
  return {
    hasCatalogModels: true,
    reasoningOptions,
    effectiveReasoning,
  };
}
