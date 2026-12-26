import type { CliEngine, ExecutionPreference } from '../../api/types';
import {
  formatNativeEffectTitle,
  type BenchmarkModelSpec,
  type ModelCatalogSnapshot,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import type { AgentProfileView } from '../types/uiModels';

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

export interface InitialProfileModelDraft {
  readonly modelSelection: string;
  readonly customModelId: string;
  readonly preferredReasoning: string;
}

export function resolveInitialProfileModelDraft(
  profile: AgentProfileView,
  catalog: ModelCatalogSnapshot,
): InitialProfileModelDraft {
  const currentModel = (profile.executionPreference?.preferredModel ?? profile.preferredModel ?? '').trim();
  const currentReasoning = (
    profile.executionPreference?.preferredReasoning ??
    profile.preferredReasoning ??
    ''
  ).trim();
  if (currentModel.length === 0) {
    return { modelSelection: '', customModelId: '', preferredReasoning: currentReasoning };
  }
  if (catalog.models.length === 0 || !catalog.modelsById.has(currentModel)) {
    return {
      modelSelection: CUSTOM_MODEL_OPTION,
      customModelId: currentModel,
      preferredReasoning: currentReasoning,
    };
  }
  return {
    modelSelection: currentModel,
    customModelId: '',
    preferredReasoning: currentReasoning,
  };
}

function inferProfileCliEngine(
  modelId: string,
  catalog: ModelCatalogSnapshot,
  fallback?: CliEngine | null,
): CliEngine {
  const catalogEntry = catalog.modelsById.get(modelId);
  if (catalogEntry !== undefined) {
    return catalogEntry.provider;
  }
  const lower = modelId.trim().toLowerCase();
  if (lower.startsWith('agy/') || lower.startsWith('gemini') || lower.includes('agy')) {
    return 'agy';
  }
  if (lower.startsWith('claude')) {
    return 'claude';
  }
  if (lower.startsWith('gpt') || lower.startsWith('codex') || /^o\d/.test(lower)) {
    return 'codex';
  }
  return fallback ?? 'codex';
}

export function resolveEditedModelAndReasoning(params: {
  readonly hasCatalogModels: boolean;
  readonly modelSelection: string;
  readonly customModelId: string;
  readonly effectiveReasoning: string;
}): { readonly preferredModel: string | null; readonly preferredReasoning: string | null } {
  const rawModel =
    !params.hasCatalogModels || params.modelSelection === CUSTOM_MODEL_OPTION
      ? params.customModelId.trim()
      : params.modelSelection.trim();
  const rawReasoning = params.effectiveReasoning.trim();
  const preferredModel = rawModel.length > 0 ? rawModel : null;
  const preferredReasoning = preferredModel !== null && rawReasoning.length > 0 ? rawReasoning : null;
  return { preferredModel, preferredReasoning };
}

export function buildUpdatedExecutionPreference(
  profile: AgentProfileView,
  preferredModel: string | null,
  preferredReasoning: string | null,
  catalog: ModelCatalogSnapshot,
): ExecutionPreference | null {
  const prevModel = (profile.executionPreference?.preferredModel ?? profile.preferredModel ?? '').trim() || null;
  const prevReasoning =
    (profile.executionPreference?.preferredReasoning ?? profile.preferredReasoning ?? '').trim() || null;
  if (preferredModel === prevModel && preferredReasoning === prevReasoning) {
    return profile.executionPreference ?? null;
  }
  if (preferredModel === null) {
    return null;
  }
  return {
    cliEngine: inferProfileCliEngine(preferredModel, catalog, profile.executionPreference?.cliEngine),
    preferredModel,
    preferredReasoning,
    capabilities:
      profile.executionPreference !== undefined &&
      profile.executionPreference !== null &&
      profile.executionPreference.capabilities.length > 0
        ? profile.executionPreference.capabilities
        : profile.baseCapabilities,
    rolePromptDigestHex: profile.executionPreference?.rolePromptDigestHex ?? null,
  };
}

export function resolveReasoningTiers(catalog: ModelCatalogSnapshot, modelId: string): readonly string[] {
  const found = catalog.modelsById.get(modelId);
  return found !== undefined && found.effects.length > 0 ? found.effects : STANDARD_REASONING_TIERS;
}
