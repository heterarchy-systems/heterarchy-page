import {
  clampBenchmarkModelEffect,
  getModelCatalogSnapshot,
  isExcludedBenchmarkModelId,
  migrateRetiredBenchmarkModelId,
  requireLoadedModelCatalog,
  type BenchmarkModelSpec,
  type ModelCatalogSnapshot,
} from './modelCatalog';

function pickBestRoleModel(
  role: 'COORDINATOR' | 'WORKER' | 'VERIFIER',
  excludedModelIds: readonly string[] | undefined,
  catalog: ModelCatalogSnapshot,
): BenchmarkModelSpec {
  const loaded = requireLoadedModelCatalog(catalog);
  const allowed = loaded.models.filter(
    (model) => !isExcludedBenchmarkModelId(model.id, excludedModelIds, loaded),
  );
  const pool = allowed.length > 0 ? allowed : [loaded.defaultModel];
  const ranked = [...pool].sort((a, b) => {
    const diff = b.roleAffinity[role] - a.roleAffinity[role];
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });
  return ranked[0] ?? loaded.defaultModel;
}

/**
 * Resolves the Coordinator model/effect when switching execution model modes or exclusions:
 * keeps the user's current model if allowed, otherwise promotes the highest Coordinator-affinity
 * allowed model (e.g. `claude-opus-5-5 · high` for `Claude 전용`).
 */
export function resolveCoordinatorSelectionForExclusions(
  preferredModelId: string,
  preferredEffect: string | undefined,
  excludedModelIds: readonly string[] | undefined,
  catalog: ModelCatalogSnapshot = getModelCatalogSnapshot(),
): { readonly model: BenchmarkModelSpec; readonly effect: string } {
  const canonical = migrateRetiredBenchmarkModelId(preferredModelId, undefined, catalog);
  const exact = catalog.modelsById.get(canonical);
  if (exact !== undefined && !isExcludedBenchmarkModelId(exact.id, excludedModelIds, catalog)) {
    return {
      model: exact,
      effect: clampBenchmarkModelEffect(exact, preferredEffect ?? ''),
    };
  }
  const recommended = pickBestRoleModel('COORDINATOR', excludedModelIds, catalog);
  const recEffect = recommended.recommendedEffects.COORDINATOR;
  return {
    model: recommended,
    effect: clampBenchmarkModelEffect(recommended, recEffect),
  };
}
