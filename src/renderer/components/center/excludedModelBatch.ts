import type { BenchmarkModelSpec } from '../../config/modelCatalog';
import { isModelExcluded } from './orchestrationPromptBuilders';

export interface ProviderExclusionBatchInput {
  readonly allModels: readonly BenchmarkModelSpec[];
  readonly currentManualExclusions: readonly string[];
  readonly lockedExcludedModelIds: readonly string[];
  readonly providerModels: readonly BenchmarkModelSpec[];
  readonly nextExclude: boolean;
}

export interface ProviderExclusionBatchResult {
  readonly changed: boolean;
  readonly blockedByMinOne: boolean;
  readonly nextManualExclusions: readonly string[];
}

/**
 * Atomically excludes or restores all unlocked models belonging to a single provider family,
 * enforcing the global "at least one allowed model must remain" invariant.
 */
export function computeProviderExclusionBatch({
  allModels,
  currentManualExclusions,
  lockedExcludedModelIds,
  providerModels,
  nextExclude,
}: ProviderExclusionBatchInput): ProviderExclusionBatchResult {
  const unlockedProviderModels = providerModels.filter(
    (model) => !isModelExcluded(model.id, lockedExcludedModelIds),
  );
  if (unlockedProviderModels.length === 0) {
    return {
      changed: false,
      blockedByMinOne: false,
      nextManualExclusions: currentManualExclusions,
    };
  }

  const targetIdsLower = new Set(unlockedProviderModels.map((model) => model.id.trim().toLowerCase()));

  if (!nextExclude) {
    const nextManualExclusions = currentManualExclusions.filter(
      (id) => !targetIdsLower.has(id.trim().toLowerCase()),
    );
    return {
      changed: nextManualExclusions.length !== currentManualExclusions.length,
      blockedByMinOne: false,
      nextManualExclusions,
    };
  }

  const candidate: string[] = [...currentManualExclusions];
  for (const model of unlockedProviderModels) {
    if (!isModelExcluded(model.id, candidate)) {
      candidate.push(model.id);
    }
  }
  const effectiveCandidate = [...candidate, ...lockedExcludedModelIds];
  const remainingAllowed = allModels.filter((model) => !isModelExcluded(model.id, effectiveCandidate));
  if (remainingAllowed.length === 0) {
    return {
      changed: false,
      blockedByMinOne: true,
      nextManualExclusions: currentManualExclusions,
    };
  }
  return {
    changed: candidate.length !== currentManualExclusions.length,
    blockedByMinOne: false,
    nextManualExclusions: candidate,
  };
}
