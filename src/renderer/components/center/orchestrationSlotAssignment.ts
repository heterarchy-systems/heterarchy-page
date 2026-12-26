import type { ComposerAgentSlotSpec, ComposerSlotRole } from '../../api/types';
import {
  canonicalizeBenchmarkModelId,
  getModelCatalogSnapshot,
  migrateRetiredBenchmarkModelId,
  requireLoadedModelCatalog,
  type BenchmarkModelSpec,
  type ModelCatalogSnapshot,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import {
  createComposerRoleRecord,
  formatCanonicalSlotRosterName,
} from '../../config/slotRosterRules';

export const EXECUTION_AGENT_COUNT_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

export function clampTurnCount(count: number): number {
  if (!Number.isFinite(count)) {
    return 1;
  }
  return Math.max(1, Math.min(12, Math.round(count)));
}

/**
 * Computes the East-West independent Verifier quorum required for `authorCount` workers
 * (`required_verifier_quorum = ceil(authors / 4).max(1)` per Heterarchy DAG Harness #138).
 */
export function computeRequiredVerifierQuorum(authorCount: number): number {
  const safeAuthors = Math.max(1, Math.round(authorCount));
  return Math.max(1, Math.ceil(safeAuthors / 4));
}

/**
 * Checks whether `modelId` is blocked by `excludedModelIds` using exact canonical ID
 * or base model family prefix matching (e.g. `gemini-helium` blocks `gemini-helium-*`).
 */
export function isModelExcluded(
  modelId: string,
  excludedModelIds?: readonly string[],
): boolean {
  if (excludedModelIds === undefined || excludedModelIds.length === 0) {
    return false;
  }
  const normalizedTarget = canonicalizeBenchmarkModelId(modelId).trim().toLowerCase();
  if (normalizedTarget.length === 0) {
    return false;
  }
  for (const rawEntry of excludedModelIds) {
    const entry = canonicalizeBenchmarkModelId(rawEntry).trim().toLowerCase();
    if (entry.length === 0) {
      continue;
    }
    if (normalizedTarget === entry || normalizedTarget.startsWith(`${entry}-`)) {
      return true;
    }
  }
  return false;
}

/**
 * Resolves a benchmark model that is not in `excludedModelIds`, falling back to the first
 * allowed model in the catalog (or `catalog.defaultModel` if all are excluded).
 */
export function resolveAllowedBenchmarkModel(
  preferredModelId: string,
  excludedModelIds?: readonly string[],
  catalog: ModelCatalogSnapshot = getModelCatalogSnapshot(),
): BenchmarkModelSpec {
  const loaded = requireLoadedModelCatalog(catalog);
  const canonicalPreferred = migrateRetiredBenchmarkModelId(preferredModelId, undefined, loaded);
  const exact = loaded.modelsById.get(canonicalPreferred);
  if (exact !== undefined && !isModelExcluded(exact.id, excludedModelIds)) {
    return exact;
  }
  const firstAllowed = loaded.models.find((m) => !isModelExcluded(m.id, excludedModelIds));
  return firstAllowed ?? exact ?? loaded.defaultModel;
}

/**
 * Clamps `requestedEffect` to the target model's declared native `effects` list.
 */
export function clampModelEffect(model: BenchmarkModelSpec, requestedEffect: string): string {
  return model.effects.includes(requestedEffect) ? requestedEffect : model.defaultEffect;
}

function defaultRoleDistribution(totalSlots: number): readonly ComposerSlotRole[] {
  const safeTotal = clampTurnCount(totalSlots);
  if (safeTotal === 1) {
    return ['COORDINATOR'];
  }
  if (safeTotal === 2) {
    return ['COORDINATOR', 'VERIFIER'];
  }
  const remaining = safeTotal - 1;
  let workerCount = 1;
  for (let candidateWorkers = remaining - 1; candidateWorkers >= 1; candidateWorkers -= 1) {
    const requiredVerifiers = computeRequiredVerifierQuorum(candidateWorkers);
    if (candidateWorkers + requiredVerifiers <= remaining) {
      workerCount = candidateWorkers;
      break;
    }
  }
  const verifierCount = Math.max(1, remaining - workerCount);
  const roles: ComposerSlotRole[] = ['COORDINATOR'];
  for (let i = 0; i < workerCount; i += 1) {
    roles.push('WORKER');
  }
  for (let i = 0; i < verifierCount; i += 1) {
    roles.push('VERIFIER');
  }
  return roles;
}

export function resolveSlotAllowSubagents(slot: ComposerAgentSlotSpec | undefined): boolean {
  return slot?.allowSubagents === true;
}

export function defaultSlotObjective(
  role: ComposerSlotRole,
  roleOrdinal: number,
  totalRoleCount: number,
): string {
  switch (role) {
    case 'COORDINATOR':
      return 'Decompose task waves/slices, enforce disjoint write_files, and gate settlement.';
    case 'RESEARCHER':
      return `Investigate codebase architecture, docs, and dependencies read-only for slice #${String(roleOrdinal)} and publish source-grounded evidence packets without editing workspace files.`;
    case 'REVIEWER':
      return `Audit candidate diff_digest statically against repository contracts and engineering rules (read-only) and emit a ReviewVerdictCommand judgment for slice #${String(roleOrdinal)}.`;
    case 'VERIFIER':
      return 'Independently verify GateProof (exit_code == 0), preimage manifests, converged diff digest, and scoped minimal tests for modified crates/files only (never blind make test or cargo test --workspace).';
    case 'SYNTHESIZER':
      return 'Compile the final change summary, handoff/release notes, and Alexandria memory admission candidates without modifying workspace files or spawning subagents.';
    case 'LEADER_CANDIDATE':
      return `Lead tactical slice #${String(roleOrdinal)} and coordinate peer handoffs.`;
    case 'WORKER':
      return totalRoleCount === 1
        ? "Implement the complete planned changes from @coordinator's specification within declared write_files scope and verify only modified crates/files with targeted tests (never blind make test or cargo test --workspace)."
        : `Execute @worker-${String(roleOrdinal)}'s assigned slice (#${String(roleOrdinal)} of ${String(totalRoleCount)}) from @coordinator's specification within declared write_files scope and verify only modified crates/files with targeted tests (never blind make test or cargo test --workspace).`;
  }
}

export function countRolesInList(roles: readonly ComposerSlotRole[]): Record<ComposerSlotRole, number> {
  const totals = createComposerRoleRecord(() => 0);
  for (const role of roles) {
    totals[role] += 1;
  }
  return totals;
}

/**
 * Builds `1..12` default agent slots with 1 `COORDINATOR`, `WORKER` authors, and
 * `computeRequiredVerifierQuorum(authors)` `VERIFIER`s, skipping any model in
 * `excludedModelIds` and clamping `effect` to the resolved model's valid `effects`.
 */
export function buildDefaultAgentSlots(
  count: number,
  defaultModelId: string,
  defaultEffect: string,
  excludedModelIds?: readonly string[],
  catalog: ModelCatalogSnapshot = getModelCatalogSnapshot(),
): ComposerAgentSlotSpec[] {
  const safeCount = clampTurnCount(count);
  const resolvedModel = resolveAllowedBenchmarkModel(defaultModelId, excludedModelIds, catalog);
  const resolvedEffect = clampModelEffect(resolvedModel, defaultEffect);
  const roles = defaultRoleDistribution(safeCount);
  const totalRoleCounts = countRolesInList(roles);

  const roleCounts = createComposerRoleRecord(() => 0);

  return roles.map((role, idx): ComposerAgentSlotSpec => {
    const slotIndex = idx + 1;
    roleCounts[role] += 1;
    const roleOrdinal = roleCounts[role];
    const rosterName = formatCanonicalSlotRosterName(role, roleOrdinal, slotIndex);
    return {
      slotIndex,
      rosterName,
      role,
      provider: resolvedModel.provider,
      modelId: resolvedModel.id,
      effect: resolvedEffect,
      writeFiles:
        role === 'WORKER' || (safeCount === 1 && role === 'COORDINATOR')
          ? [`src/slice-${String(slotIndex)}`]
          : [],
      objective: defaultSlotObjective(role, roleOrdinal, totalRoleCounts[role]),
      allowSubagents: false,
    };
  });
}

export interface AutoModelRecommendation {
  readonly model: BenchmarkModelSpec;
  readonly effect: string;
  readonly reason: string;
}

export interface AutoModelSelectionContext {
  readonly excludedModelIds?: readonly string[] | undefined;
  readonly roleOrdinal?: number | undefined;
  readonly usedModelIds?: readonly string[] | undefined;
  readonly usedProvidersForRole?: readonly ModelProviderFamilyTab[] | undefined;
  readonly catalog?: ModelCatalogSnapshot | undefined;
}

function resolveCatalogFromContext(context: AutoModelSelectionContext): ModelCatalogSnapshot {
  return context.catalog ?? getModelCatalogSnapshot();
}

function roleLabelKorean(role: ComposerSlotRole): string {
  switch (role) {
    case 'COORDINATOR':
      return '총괄';
    case 'RESEARCHER':
      return '사전 조사';
    case 'REVIEWER':
      return '계약 리뷰';
    case 'SYNTHESIZER':
      return '종합 정리';
    case 'LEADER_CANDIDATE':
      return '전술 리드';
    case 'VERIFIER':
      return '독립 검증';
    case 'WORKER':
      return '구현 워커';
  }
}

function pickCrossProviderCandidate(
  ranked: readonly BenchmarkModelSpec[],
  role: 'VERIFIER' | 'REVIEWER',
  bestScore: number,
  usedRoleProviders: ReadonlySet<ModelProviderFamilyTab>,
  usedModelSet: ReadonlySet<string>,
): { readonly chosen: BenchmarkModelSpec | undefined; readonly crossProvider: boolean } {
  const crossProvider = ranked.find(
    (m) =>
      m.roleAffinity[role] >= Math.max(82, bestScore - 14) &&
      !usedRoleProviders.has(m.provider) &&
      !usedModelSet.has(m.id),
  );
  if (crossProvider !== undefined) {
    return { chosen: crossProvider, crossProvider: true };
  }
  const distinct = ranked.find(
    (m) => m.roleAffinity[role] >= Math.max(80, bestScore - 16) && !usedModelSet.has(m.id),
  );
  return { chosen: distinct, crossProvider: false };
}

function pickDistributedSpecialist(
  ranked: readonly BenchmarkModelSpec[],
  role: 'WORKER' | 'RESEARCHER',
  bestModel: BenchmarkModelSpec,
  bestScore: number,
  roleOrdinal: number,
  usedModelSet: ReadonlySet<string>,
): BenchmarkModelSpec {
  const specialistPool = ranked.filter((m) => m.roleAffinity[role] >= Math.max(82, bestScore - 14));
  if (specialistPool.length <= 1) {
    return bestModel;
  }
  const unused = specialistPool.find((m) => !usedModelSet.has(m.id));
  if (unused !== undefined) {
    return unused;
  }
  const ordinalIdx = Math.max(0, roleOrdinal - 1);
  return specialistPool[ordinalIdx % specialistPool.length] ?? bestModel;
}

function pickModelForRoleDiversity(
  role: ComposerSlotRole,
  ranked: readonly BenchmarkModelSpec[],
  bestModel: BenchmarkModelSpec,
  bestScore: number,
  roleOrdinal: number,
  usedRoleProviders: ReadonlySet<ModelProviderFamilyTab>,
  usedModelSet: ReadonlySet<string>,
): { readonly model: BenchmarkModelSpec; readonly diversityApplied: boolean } {
  if ((role === 'VERIFIER' || role === 'REVIEWER') && roleOrdinal > 1) {
    const picked = pickCrossProviderCandidate(ranked, role, bestScore, usedRoleProviders, usedModelSet);
    return picked.chosen !== undefined
      ? { model: picked.chosen, diversityApplied: picked.crossProvider }
      : { model: bestModel, diversityApplied: false };
  }
  if (role === 'WORKER' || role === 'RESEARCHER') {
    return {
      model: pickDistributedSpecialist(ranked, role, bestModel, bestScore, roleOrdinal, usedModelSet),
      diversityApplied: false,
    };
  }
  if (role === 'LEADER_CANDIDATE' && roleOrdinal > 1) {
    const minScore = Math.max(84, bestScore - 12);
    const leader = ranked.find(
      (m) => m.roleAffinity.LEADER_CANDIDATE >= minScore && !usedModelSet.has(m.id),
    );
    return { model: leader ?? bestModel, diversityApplied: false };
  }
  return { model: bestModel, diversityApplied: false };
}

/**
 * Recommends the best allowed model and native reasoning effect for a slot's `role`
 * based on declarative model characteristics (`roleAffinity`, `recommendedEffects`, `strengthLabel`).
 */
export function recommendModelForSlotRole(
  role: ComposerSlotRole,
  context: AutoModelSelectionContext = {},
): AutoModelRecommendation {
  const catalog = requireLoadedModelCatalog(resolveCatalogFromContext(context));
  const allowed = catalog.models.filter((m) => !isModelExcluded(m.id, context.excludedModelIds));
  const pool = allowed.length > 0 ? allowed : [catalog.defaultModel];

  const ranked = [...pool].sort((a, b) => {
    const scoreDiff = b.roleAffinity[role] - a.roleAffinity[role];
    return scoreDiff !== 0 ? scoreDiff : a.id.localeCompare(b.id);
  });

  const bestModel = ranked[0] ?? catalog.defaultModel;
  const bestScore = bestModel.roleAffinity[role];
  const roleOrdinal = context.roleOrdinal ?? 1;
  const usedModelSet = new Set(context.usedModelIds ?? []);
  const usedRoleProviders = new Set(context.usedProvidersForRole ?? []);
  const { model: chosen, diversityApplied } = pickModelForRoleDiversity(
    role,
    ranked,
    bestModel,
    bestScore,
    roleOrdinal,
    usedRoleProviders,
    usedModelSet,
  );

  const effect = clampModelEffect(chosen, chosen.recommendedEffects[role]);
  const roleTag = diversityApplied ? '교차 검증' : roleLabelKorean(role);

  return {
    model: chosen,
    effect,
    reason: `자동 · ${roleTag} (${chosen.strengthLabel})`,
  };
}
