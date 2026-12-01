import {
  BENCHMARK_MODELS,
  DEFAULT_BENCHMARK_MODEL,
  clampBenchmarkModelEffect,
  isExcludedBenchmarkModelId,
  migrateRetiredBenchmarkModelId,
  type BenchmarkModelSpec,
  type ModelAffinityRole,
} from '../config/modelCatalog';
import type { CliEngine } from './types';

export type RecruitedMemberRole = 'worker' | 'helper' | 'verifier';

export interface ResolvedRecruitedModel {
  readonly provider: CliEngine;
  readonly modelId: string;
  readonly effect: string;
}

export interface PickBestAllowedModelParams {
  readonly role: RecruitedMemberRole;
  readonly roleOrdinal?: number | undefined;
  readonly usedModelIds?: ReadonlySet<string> | undefined;
  readonly usedProviders?: ReadonlySet<CliEngine> | undefined;
  readonly excludedModelIds: readonly string[] | undefined;
  readonly availableProviders: ReadonlySet<CliEngine> | undefined;
  readonly coordinatorModelId: string;
  readonly coordinatorProvider: CliEngine;
  readonly coordinatorEffect: string;
}

export interface ResolveRecruitedMemberModelParams extends PickBestAllowedModelParams {
  readonly rawModel: string;
  readonly rawEffect: string;
  readonly roleOrdinal: number;
  readonly ignoreClonedCoordinatorModel: boolean;
  readonly usedModelIds: ReadonlySet<string>;
  readonly usedProviders: ReadonlySet<CliEngine>;
}

export function affinityRoleForMember(role: RecruitedMemberRole): ModelAffinityRole {
  return role === 'verifier' ? 'VERIFIER' : 'WORKER';
}

export function isProviderUsable(
  provider: CliEngine,
  availableProviders: ReadonlySet<CliEngine> | undefined,
): boolean {
  if (availableProviders === undefined || availableProviders.size === 0) {
    return true;
  }
  return availableProviders.has(provider);
}

function buildCandidateModelPool(
  excludedModelIds: readonly string[] | undefined,
  availableProviders: ReadonlySet<CliEngine> | undefined,
): readonly BenchmarkModelSpec[] {
  const nonExcluded = BENCHMARK_MODELS.filter(
    (model) => !isExcludedBenchmarkModelId(model.id, excludedModelIds),
  );
  const usablePool = nonExcluded.filter((model) =>
    isProviderUsable(model.provider, availableProviders),
  );
  return usablePool.length > 0 ? usablePool : nonExcluded;
}

function selectDiverseVerifier(params: {
  readonly ranked: readonly BenchmarkModelSpec[];
  readonly best: BenchmarkModelSpec;
  readonly usedModelIds: ReadonlySet<string>;
  readonly usedProviders: ReadonlySet<CliEngine>;
}): BenchmarkModelSpec {
  const bestScore = params.best.roleAffinity.VERIFIER;
  const crossProvider = params.ranked.find(
    (m) =>
      m.roleAffinity.VERIFIER >= Math.max(82, bestScore - 14) &&
      !params.usedProviders.has(m.provider) &&
      !params.usedModelIds.has(m.id),
  );
  if (crossProvider !== undefined) {
    return crossProvider;
  }
  return (
    params.ranked.find(
      (m) =>
        m.roleAffinity.VERIFIER >= Math.max(80, bestScore - 16) &&
        !params.usedModelIds.has(m.id),
    ) ?? params.best
  );
}

function selectDiverseWorker(params: {
  readonly ranked: readonly BenchmarkModelSpec[];
  readonly best: BenchmarkModelSpec;
  readonly roleOrdinal: number;
  readonly usedModelIds: ReadonlySet<string>;
}): BenchmarkModelSpec {
  const bestScore = params.best.roleAffinity.WORKER;
  const specialistPool = params.ranked.filter(
    (m) => m.roleAffinity.WORKER >= Math.max(82, bestScore - 14),
  );
  if (specialistPool.length <= 1) {
    return params.best;
  }
  const unused = specialistPool.find((m) => !params.usedModelIds.has(m.id));
  if (unused !== undefined) {
    return unused;
  }
  const index = Math.max(0, params.roleOrdinal - 1) % specialistPool.length;
  return specialistPool[index] ?? params.best;
}

export function selectDiverseRoleSpecialist(params: {
  readonly ranked: readonly BenchmarkModelSpec[];
  readonly affinityRole: ModelAffinityRole;
  readonly roleOrdinal: number;
  readonly usedModelIds: ReadonlySet<string>;
  readonly usedProviders: ReadonlySet<CliEngine>;
}): BenchmarkModelSpec | undefined {
  const best = params.ranked[0];
  if (best === undefined) {
    return undefined;
  }
  if (params.affinityRole === 'VERIFIER') {
    return selectDiverseVerifier({
      ranked: params.ranked,
      best,
      usedModelIds: params.usedModelIds,
      usedProviders: params.usedProviders,
    });
  }
  return selectDiverseWorker({
    ranked: params.ranked,
    best,
    roleOrdinal: params.roleOrdinal,
    usedModelIds: params.usedModelIds,
  });
}

export function isCoordinatorModelMonoculture(params: {
  readonly memberModels: readonly string[];
  readonly coordinatorModelId: string;
  readonly excludedModelIds: readonly string[] | undefined;
  readonly availableProviders: ReadonlySet<CliEngine> | undefined;
}): boolean {
  if (params.memberModels.length < 2) {
    return false;
  }
  const canonicalCoordinator = migrateRetiredBenchmarkModelId(params.coordinatorModelId);
  if (canonicalCoordinator.length === 0) {
    return false;
  }
  const allCloned = params.memberModels.every(
    (raw) => migrateRetiredBenchmarkModelId(raw) === canonicalCoordinator,
  );
  if (!allCloned) {
    return false;
  }
  const usableAllowedCount = BENCHMARK_MODELS.filter(
    (m) =>
      !isExcludedBenchmarkModelId(m.id, params.excludedModelIds) &&
      isProviderUsable(m.provider, availableProvidersOrUndefined(params.availableProviders)),
  ).length;
  return usableAllowedCount >= 2;
}

function availableProvidersOrUndefined(
  providers: ReadonlySet<CliEngine> | undefined,
): ReadonlySet<CliEngine> | undefined {
  return providers;
}

export function isCoordinatorTopSpecialistForRole(params: {
  readonly coordinatorModelId: string;
  readonly role: RecruitedMemberRole;
  readonly excludedModelIds: readonly string[] | undefined;
  readonly availableProviders: ReadonlySet<CliEngine> | undefined;
}): boolean {
  const canonicalCoordinator = migrateRetiredBenchmarkModelId(params.coordinatorModelId);
  const candidates = buildCandidateModelPool(params.excludedModelIds, params.availableProviders);
  const affinityRole = affinityRoleForMember(params.role);
  const coordSpec = candidates.find((m) => m.id === canonicalCoordinator);
  if (coordSpec === undefined) {
    return false;
  }
  let topScore = 0;
  for (const candidate of candidates) {
    topScore = Math.max(topScore, candidate.roleAffinity[affinityRole]);
  }
  return coordSpec.roleAffinity[affinityRole] >= topScore;
}

export function pickBestAllowedModelForRole(
  params: PickBestAllowedModelParams,
): ResolvedRecruitedModel {
  const affinityRole = affinityRoleForMember(params.role);
  const candidates = buildCandidateModelPool(params.excludedModelIds, params.availableProviders);
  const ranked = [...candidates].sort(
    (a, b) => b.roleAffinity[affinityRole] - a.roleAffinity[affinityRole],
  );
  const chosen = selectDiverseRoleSpecialist({
    ranked,
    affinityRole,
    roleOrdinal: params.roleOrdinal ?? 1,
    usedModelIds: params.usedModelIds ?? new Set<string>(),
    usedProviders: params.usedProviders ?? new Set<CliEngine>(),
  });
  if (chosen !== undefined) {
    const preferred = chosen.recommendedEffects[affinityRole] ?? chosen.defaultEffect;
    return {
      provider: chosen.provider,
      modelId: chosen.id,
      effect: clampBenchmarkModelEffect(chosen, preferred),
    };
  }
  const canonicalCoordinator = migrateRetiredBenchmarkModelId(params.coordinatorModelId);
  if (!isExcludedBenchmarkModelId(canonicalCoordinator, params.excludedModelIds)) {
    return {
      provider: params.coordinatorProvider,
      modelId: canonicalCoordinator,
      effect: params.coordinatorEffect,
    };
  }
  return {
    provider: DEFAULT_BENCHMARK_MODEL.provider,
    modelId: DEFAULT_BENCHMARK_MODEL.id,
    effect: DEFAULT_BENCHMARK_MODEL.defaultEffect,
  };
}

function matchExplicitAllowedModel(
  params: ResolveRecruitedMemberModelParams,
): BenchmarkModelSpec | undefined {
  if (params.ignoreClonedCoordinatorModel) {
    return undefined;
  }
  const canonical = migrateRetiredBenchmarkModelId(params.rawModel);
  if (canonical.length === 0) {
    return undefined;
  }
  const matched = BENCHMARK_MODELS.find((entry) => entry.id === canonical);
  if (matched === undefined || isExcludedBenchmarkModelId(matched.id, params.excludedModelIds)) {
    return undefined;
  }
  return isProviderUsable(matched.provider, params.availableProviders) ? matched : undefined;
}

export function resolveRecruitedMemberModel(
  params: ResolveRecruitedMemberModelParams,
): ResolvedRecruitedModel {
  const matched = matchExplicitAllowedModel(params);
  if (matched !== undefined) {
    const affinityRole = affinityRoleForMember(params.role);
    const fallbackEffect = matched.recommendedEffects[affinityRole] ?? matched.defaultEffect;
    const desiredEffect = params.rawEffect.trim().length > 0 ? params.rawEffect : fallbackEffect;
    return {
      provider: matched.provider,
      modelId: matched.id,
      effect: clampBenchmarkModelEffect(matched, desiredEffect),
    };
  }
  return pickBestAllowedModelForRole(params);
}
