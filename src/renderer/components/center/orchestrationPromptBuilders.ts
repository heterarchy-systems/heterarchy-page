import type {
  ComposerAgentSlotSpec,
  ComposerSlotRole,
  ComposerSlotSelectionMode,
} from '../../api/types';
import {
  canonicalizeBenchmarkModelId,
  getModelCatalogSnapshot,
  migrateRetiredBenchmarkModelId,
  type BenchmarkModelSpec,
  type ModelCatalogSnapshot,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import {
  COMPOSER_FIRST_CLASS_ROLES,
  SLOT_ROLE_BADGE_META,
  alignExistingSlotsForTargetCount,
  applySlotRoleUpdate,
  createComposerRoleRecord,
  enforceSingleCoordinatorRole,
  formatCanonicalSlotRosterName,
  resolveSlotRosterName,
  type SlotRoleBadgeMeta,
} from '../../config/slotRosterRules';
import type { ComposerExecutionMode } from './FloatingComposer';

export { COMPOSER_FIRST_CLASS_ROLES, SLOT_ROLE_BADGE_META, applySlotRoleUpdate };
export type { ComposerAgentSlotSpec, ComposerSlotRole, ComposerSlotSelectionMode, SlotRoleBadgeMeta };

export const EXECUTION_AGENT_COUNT_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

const DAG_INTENT_REGEX = /(dag\s*모드|dag\s*mode|dag로|dag\s*오케스트레이션|오케스트레이션\s*모드)/i;
const AGENT_COUNT_REGEX = /(1[0-2]|[1-9])\s*(?:명|개)\s*(?:의\s*)?(?:에이전트|워커|노드)?/;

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
 * or base model family prefix matching (e.g. `gemini-4-argon` blocks `gemini-4-argon-*`).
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
  const canonicalPreferred = migrateRetiredBenchmarkModelId(preferredModelId, undefined, catalog);
  const exact = catalog.modelsById.get(canonicalPreferred);
  if (exact !== undefined && !isModelExcluded(exact.id, excludedModelIds)) {
    return exact;
  }
  const firstAllowed = catalog.models.find((m) => !isModelExcluded(m.id, excludedModelIds));
  return firstAllowed ?? exact ?? catalog.defaultModel;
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

function resolveSlotAllowSubagents(slot: ComposerAgentSlotSpec | undefined): boolean {
  return slot?.allowSubagents === true;
}

function defaultSlotObjective(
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

function countRolesInList(roles: readonly ComposerSlotRole[]): Record<ComposerSlotRole, number> {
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

/**
 * Recommends the best allowed model and native reasoning effect for a slot's `role`
 * based on declarative model characteristics (`roleAffinity`, `recommendedEffects`, `strengthLabel`).
 *
 * - Strictly skips models in `excludedModelIds`.
 * - For `VERIFIER` / `REVIEWER`: prefers cross-provider adversarial independence when multiple slots exist.
 * - For `WORKER` / `RESEARCHER`: distributes across top specialists to balance strengths.
 */
export function recommendModelForSlotRole(
  role: ComposerSlotRole,
  context: AutoModelSelectionContext = {},
): AutoModelRecommendation {
  const catalog = resolveCatalogFromContext(context);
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
  let chosen = bestModel;
  let diversityApplied = false;

  if ((role === 'VERIFIER' || role === 'REVIEWER') && roleOrdinal > 1) {
    const picked = pickCrossProviderCandidate(ranked, role, bestScore, usedRoleProviders, usedModelSet);
    if (picked.chosen !== undefined) {
      chosen = picked.chosen;
      diversityApplied = picked.crossProvider;
    }
  } else if (role === 'WORKER' || role === 'RESEARCHER') {
    chosen = pickDistributedSpecialist(ranked, role, bestModel, bestScore, roleOrdinal, usedModelSet);
  } else if (role === 'LEADER_CANDIDATE' && roleOrdinal > 1) {
    chosen =
      ranked.find(
        (m) => m.roleAffinity.LEADER_CANDIDATE >= Math.max(84, bestScore - 12) && !usedModelSet.has(m.id),
      ) ?? bestModel;
  }

  const effect = clampModelEffect(chosen, chosen.recommendedEffects[role]);
  const roleTag = diversityApplied ? '교차 검증' : roleLabelKorean(role);

  return {
    model: chosen,
    effect,
    reason: `자동 · ${roleTag} (${chosen.strengthLabel})`,
  };
}

/** Returns true when `slots` is non-empty and every slot is in automatic role-matching mode. */
export function areAllSlotsAutoSelected(slots: readonly ComposerAgentSlotSpec[]): boolean {
  return slots.length > 0 && slots.every((slot) => slot.selectionMode === 'auto');
}

/**
 * Applies role-and-characteristic automatic model/effect assignment to every slot in `slots`,
 * respecting `excludedModelIds` and cross-slot diversity.
 */
export function autoAssignAgentSlots(
  slots: readonly ComposerAgentSlotSpec[],
  excludedModelIds?: readonly string[],
  catalog: ModelCatalogSnapshot = getModelCatalogSnapshot(),
): ComposerAgentSlotSpec[] {
  const roleCounts = createComposerRoleRecord(() => 0);
  const usedModelsByRole = createComposerRoleRecord<string[]>(() => []);
  const usedProvidersByRole = createComposerRoleRecord<ModelProviderFamilyTab[]>(() => []);
  const usedRosterNames = new Set<string>();

  return slots.map((slot, idx): ComposerAgentSlotSpec => {
    const slotIndex = idx + 1;
    const role = enforceSingleCoordinatorRole(slot.role, roleCounts.COORDINATOR > 0);
    roleCounts[role] += 1;
    const roleOrdinal = roleCounts[role];
    const rosterName = resolveSlotRosterName({
      existingRosterName: slot.rosterName,
      role,
      roleOrdinal,
      slotIndex,
      usedNames: usedRosterNames,
    });
    const recommendation = recommendModelForSlotRole(role, {
      excludedModelIds,
      roleOrdinal,
      usedModelIds: usedModelsByRole[role],
      usedProvidersForRole: usedProvidersByRole[role],
      catalog,
    });
    usedModelsByRole[role].push(recommendation.model.id);
    usedProvidersByRole[role].push(recommendation.model.provider);
    return {
      ...slot,
      slotIndex,
      rosterName,
      role,
      provider: recommendation.model.provider,
      modelId: recommendation.model.id,
      effect: recommendation.effect,
      selectionMode: 'auto',
      selectionReason: recommendation.reason,
      allowSubagents: resolveSlotAllowSubagents(slot),
    };
  });
}

/**
 * Builds `1..12` slots where every slot is automatically matched to the optimal model & native
 * effect for its role (`COORDINATOR` / `WORKER` / `VERIFIER`), skipping `excludedModelIds`.
 */
export function buildAutoAgentSlots(
  count: number,
  excludedModelIds?: readonly string[],
  catalog: ModelCatalogSnapshot = getModelCatalogSnapshot(),
): ComposerAgentSlotSpec[] {
  const base = buildDefaultAgentSlots(
    count,
    catalog.defaultModel.id,
    catalog.defaultModel.defaultEffect,
    excludedModelIds,
    catalog,
  );
  return autoAssignAgentSlots(base, excludedModelIds, catalog);
}

/**
 * Builds `1..12` Coordinator-led auto DAG slots: slot #01 (`COORDINATOR`) uses the
 * caller's chosen allowed model + clamped effect in `selectionMode: 'manual'`, while
 * downstream slots `2..count` stay in `selectionMode: 'auto'`.
 */
export function buildCoordinatorLedAutoDagSlots(
  count: number,
  coordinatorModelId: string,
  coordinatorEffect: string,
  excludedModelIds?: readonly string[],
  catalog: ModelCatalogSnapshot = getModelCatalogSnapshot(),
): ComposerAgentSlotSpec[] {
  const autoSlots = buildAutoAgentSlots(count, excludedModelIds, catalog);
  const coordinatorModel = resolveAllowedBenchmarkModel(
    coordinatorModelId,
    excludedModelIds,
    catalog,
  );
  const clampedEffect = clampModelEffect(coordinatorModel, coordinatorEffect);
  return autoSlots.map((slot, idx): ComposerAgentSlotSpec => {
    if (idx !== 0) {
      return slot;
    }
    return {
      ...slot,
      provider: coordinatorModel.provider,
      modelId: coordinatorModel.id,
      effect: clampedEffect,
      selectionMode: 'manual',
      selectionReason: undefined,
    };
  });
}

export function resolveInitialCoordinatorLedDagSlots(params: {
  readonly savedSlots: readonly ComposerAgentSlotSpec[] | undefined;
  readonly defaultSlots: readonly ComposerAgentSlotSpec[];
  readonly count: number;
  readonly excludedModelIds: readonly string[];
  readonly catalog?: ModelCatalogSnapshot | undefined;
}): readonly ComposerAgentSlotSpec[] {
  if (params.savedSlots !== undefined) {
    return params.savedSlots;
  }
  if (params.defaultSlots.length > 0) {
    return params.defaultSlots;
  }
  const catalog = params.catalog ?? getModelCatalogSnapshot();
  return buildCoordinatorLedAutoDagSlots(
    params.count,
    catalog.defaultModel.id,
    catalog.defaultModel.defaultEffect,
    params.excludedModelIds,
    catalog,
  );
}

function areDownstreamSlotsAuto(slots: readonly ComposerAgentSlotSpec[]): boolean {
  return slots.length > 1 && slots.slice(1).every((slot) => slot.selectionMode === 'auto');
}

function isReconciledSlotAuto(
  existing: ComposerAgentSlotSpec | undefined,
  idx: number,
  allAuto: boolean,
  downstreamAuto: boolean,
): boolean {
  if (existing !== undefined) {
    return existing.selectionMode === 'auto';
  }
  return idx > 0 ? allAuto || downstreamAuto : allAuto;
}

/**
 * Reconciles an existing slot list to `targetCount` (`1..12`) while enforcing
 * `excludedModelIds`, per-model valid `effects`, and reactive role-characteristic
 * re-matching for slots in `selectionMode === 'auto'`.
 */
export function reconcileAgentSlots(
  currentSlots: readonly ComposerAgentSlotSpec[],
  targetCount: number,
  defaultModelId: string,
  defaultEffect: string,
  excludedModelIds?: readonly string[],
  catalog: ModelCatalogSnapshot = getModelCatalogSnapshot(),
): ComposerAgentSlotSpec[] {
  const safeCount = clampTurnCount(targetCount);
  const allAuto = areAllSlotsAutoSelected(currentSlots);
  const downstreamAuto = areDownstreamSlotsAuto(currentSlots);
  const fallbackDefaults = allAuto
    ? buildAutoAgentSlots(safeCount, excludedModelIds, catalog)
    : buildDefaultAgentSlots(safeCount, defaultModelId, defaultEffect, excludedModelIds, catalog);

  const roleCounts = createComposerRoleRecord(() => 0);
  const usedModelsByRole = createComposerRoleRecord<string[]>(() => []);
  const usedProvidersByRole = createComposerRoleRecord<ModelProviderFamilyTab[]>(() => []);

  const alignedExisting = alignExistingSlotsForTargetCount(currentSlots, safeCount);
  const plannedRoles: ComposerSlotRole[] = [];
  let plannedCoordinators = 0;
  for (let idx = 0; idx < fallbackDefaults.length; idx += 1) {
    const fallbackSlot = fallbackDefaults[idx];
    const rawRole = alignedExisting[idx]?.role ?? fallbackSlot?.role ?? 'WORKER';
    const resolvedRole = enforceSingleCoordinatorRole(rawRole, plannedCoordinators > 0);
    if (resolvedRole === 'COORDINATOR') {
      plannedCoordinators += 1;
    }
    plannedRoles.push(resolvedRole);
  }
  const totalRoleCounts = countRolesInList(plannedRoles);
  const usedRosterNames = new Set<string>();

  return fallbackDefaults.map((fallbackSlot, idx): ComposerAgentSlotSpec => {
    const slotIndex = idx + 1;
    const existing = alignedExisting[idx];
    const rawRole = existing?.role ?? fallbackSlot.role;
    const role = enforceSingleCoordinatorRole(rawRole, roleCounts.COORDINATOR > 0);
    roleCounts[role] += 1;
    const roleOrdinal = roleCounts[role];
    const rosterName = resolveSlotRosterName({
      existingRosterName: existing?.rosterName,
      role,
      roleOrdinal,
      slotIndex,
      usedNames: usedRosterNames,
    });
    const writeFiles =
      existing?.writeFiles ??
      (role === 'WORKER' || (safeCount === 1 && role === 'COORDINATOR')
        ? [`src/slice-${String(slotIndex)}`]
        : []);
    const objective =
      existing?.objective ?? defaultSlotObjective(role, roleOrdinal, totalRoleCounts[role]);
    const allowSubagents = resolveSlotAllowSubagents(existing);

    const isAuto = isReconciledSlotAuto(existing, idx, allAuto, downstreamAuto);
    if (isAuto) {
      const rec = recommendModelForSlotRole(role, {
        excludedModelIds,
        roleOrdinal,
        usedModelIds: usedModelsByRole[role],
        usedProvidersForRole: usedProvidersByRole[role],
        catalog,
      });
      usedModelsByRole[role].push(rec.model.id);
      usedProvidersByRole[role].push(rec.model.provider);
      return {
        slotIndex,
        rosterName,
        role,
        provider: rec.model.provider,
        modelId: rec.model.id,
        effect: rec.effect,
        selectionMode: 'auto',
        selectionReason: rec.reason,
        writeFiles,
        objective,
        allowSubagents,
      };
    }

    if (existing === undefined) {
      usedModelsByRole[role].push(fallbackSlot.modelId);
      usedProvidersByRole[role].push(fallbackSlot.provider);
      return {
        ...fallbackSlot,
        slotIndex,
        rosterName,
        role,
        writeFiles,
        objective,
        allowSubagents: false,
      };
    }

    const modelStillAllowed = !isModelExcluded(existing.modelId, excludedModelIds);
    const resolvedManual = modelStillAllowed
      ? resolveAllowedBenchmarkModel(existing.modelId, excludedModelIds, catalog)
      : recommendModelForSlotRole(role, {
          excludedModelIds,
          roleOrdinal,
          usedModelIds: usedModelsByRole[role],
          usedProvidersForRole: usedProvidersByRole[role],
          catalog,
        }).model;
    const validEffect = clampModelEffect(
      resolvedManual,
      existing.modelId === resolvedManual.id
        ? existing.effect
        : resolvedManual.recommendedEffects[role],
    );
    usedModelsByRole[role].push(resolvedManual.id);
    usedProvidersByRole[role].push(resolvedManual.provider);
    return {
      slotIndex,
      rosterName,
      role,
      provider: resolvedManual.provider,
      modelId: resolvedManual.id,
      effect: validEffect,
      ...(existing.selectionMode !== undefined ? { selectionMode: existing.selectionMode } : {}),
      writeFiles,
      objective,
      allowSubagents,
    };
  });
}

export type DagHazardKind =
  | 'WAW'
  | 'RAW'
  | 'WAR'
  | 'CYCLE'
  | 'UNKNOWN_DEPENDENCY'
  | 'UNSAFE_PATH';

export interface DagHazardNodeInput {
  readonly id: string;
  readonly dependencies: readonly string[];
  readonly readFiles: readonly string[];
  readonly writeFiles: readonly string[];
}

export interface DagFileHazard {
  readonly kind: DagHazardKind;
  readonly nodeA: string;
  readonly nodeB: string | null;
  readonly filePath: string | null;
  readonly description: string;
}

export interface DagHazardValidationResult {
  readonly valid: boolean;
  readonly hazards: readonly DagFileHazard[];
  readonly waves: readonly (readonly string[])[];
  readonly cycleNodeIds: readonly string[];
}

function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function isSafeRepoRelativePath(rawPath: string): boolean {
  if (hasControlCharacter(rawPath)) {
    return false;
  }
  const trimmed = rawPath.trim();
  if (trimmed.length === 0) {
    return false;
  }
  if (trimmed.startsWith('/') || trimmed.includes('\\') || /^[a-zA-Z]:/.test(trimmed)) {
    return false;
  }
  const segments = trimmed.split('/');
  for (const segment of segments) {
    if (
      segment.length === 0 ||
      segment === '.' ||
      segment === '..' ||
      segment.toLowerCase() === '.git'
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Validates Heterarchy topological DAG waves and file-scope hazards:
 * - `UNSAFE_PATH`: rejects absolute paths, `..` traversal, or `.git` writes
 * - `UNKNOWN_DEPENDENCY`: rejects dependencies on missing node IDs
 * - `CYCLE`: Kahn topological wave partition + cycle detection
 * - `WAW` (`write ∩ write`), `RAW` (`write ∩ read`), `WAR` (`read ∩ write`) across unordered/concurrent nodes
 */
export function validateDagFileHazards(
  nodes: readonly DagHazardNodeInput[],
): DagHazardValidationResult {
  const hazards: DagFileHazard[] = [];
  const nodeById = new Map<string, DagHazardNodeInput>();

  for (const node of nodes) {
    nodeById.set(node.id, node);
    for (const filePath of [...node.readFiles, ...node.writeFiles]) {
      if (!isSafeRepoRelativePath(filePath)) {
        hazards.push({
          kind: 'UNSAFE_PATH',
          nodeA: node.id,
          nodeB: null,
          filePath,
          description: `Node "${node.id}" declares unsafe non-repo-relative path "${filePath}".`,
        });
      }
    }
  }

  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();
  for (const node of nodes) {
    inDegree.set(node.id, 0);
    dependents.set(node.id, []);
  }

  for (const node of nodes) {
    const uniqueDeps = new Set(node.dependencies);
    for (const depId of uniqueDeps) {
      if (!nodeById.has(depId)) {
        hazards.push({
          kind: 'UNKNOWN_DEPENDENCY',
          nodeA: node.id,
          nodeB: depId,
          filePath: null,
          description: `Node "${node.id}" depends on unknown node "${depId}".`,
        });
        continue;
      }
      inDegree.set(node.id, (inDegree.get(node.id) ?? 0) + 1);
      dependents.get(depId)?.push(node.id);
    }
  }

  // Kahn's topological wave partitioning
  const waves: string[][] = [];
  const placed = new Set<string>();
  let currentFrontier = nodes
    .map((n) => n.id)
    .filter((id) => (inDegree.get(id) ?? 0) === 0);

  while (currentFrontier.length > 0) {
    waves.push(currentFrontier);
    const nextFrontier: string[] = [];
    for (const settledId of currentFrontier) {
      placed.add(settledId);
      for (const childId of dependents.get(settledId) ?? []) {
        const nextDeg = (inDegree.get(childId) ?? 1) - 1;
        inDegree.set(childId, nextDeg);
        if (nextDeg === 0) {
          nextFrontier.push(childId);
        }
      }
    }
    currentFrontier = nextFrontier;
  }

  const cycleNodeIds = nodes.map((n) => n.id).filter((id) => !placed.has(id));
  if (cycleNodeIds.length > 0) {
    hazards.push({
      kind: 'CYCLE',
      nodeA: cycleNodeIds[0] ?? 'cycle',
      nodeB: cycleNodeIds[1] ?? null,
      filePath: null,
      description: `Topological dependency cycle detected involving nodes: ${cycleNodeIds.join(' -> ')}.`,
    });
  }

  // Compute transitive ancestors for every node to test strict partial ordering
  const ancestorsByNode = new Map<string, Set<string>>();
  const collectAncestors = (nodeId: string, stack: Set<string>): Set<string> => {
    const cached = ancestorsByNode.get(nodeId);
    if (cached !== undefined) {
      return cached;
    }
    const result = new Set<string>();
    if (stack.has(nodeId)) {
      return result;
    }
    stack.add(nodeId);
    const node = nodeById.get(nodeId);
    if (node !== undefined) {
      for (const depId of node.dependencies) {
        if (nodeById.has(depId)) {
          result.add(depId);
          for (const transitive of collectAncestors(depId, stack)) {
            result.add(transitive);
          }
        }
      }
    }
    stack.delete(nodeId);
    ancestorsByNode.set(nodeId, result);
    return result;
  };

  for (const node of nodes) {
    collectAncestors(node.id, new Set<string>());
  }

  const areNodesOrdered = (idA: string, idB: string): boolean => {
    const ancA = ancestorsByNode.get(idA);
    const ancB = ancestorsByNode.get(idB);
    return (ancA?.has(idB) ?? false) || (ancB?.has(idA) ?? false);
  };

  // Pairwise WAW / RAW / WAR hazard check across unordered nodes
  for (let i = 0; i < nodes.length; i += 1) {
    const nodeA = nodes[i];
    if (nodeA === undefined) {
      continue;
    }
    const writesA = new Set(nodeA.writeFiles.map((f) => f.trim()).filter((f) => f.length > 0));
    const readsA = new Set(nodeA.readFiles.map((f) => f.trim()).filter((f) => f.length > 0));

    for (let j = i + 1; j < nodes.length; j += 1) {
      const nodeB = nodes[j];
      if (nodeB === undefined) {
        continue;
      }
      if (areNodesOrdered(nodeA.id, nodeB.id)) {
        continue;
      }
      const writesB = new Set(nodeB.writeFiles.map((f) => f.trim()).filter((f) => f.length > 0));
      const readsB = new Set(nodeB.readFiles.map((f) => f.trim()).filter((f) => f.length > 0));

      for (const file of writesA) {
        if (writesB.has(file)) {
          hazards.push({
            kind: 'WAW',
            nodeA: nodeA.id,
            nodeB: nodeB.id,
            filePath: file,
            description: `WAW hazard: unordered nodes "${nodeA.id}" and "${nodeB.id}" both write "${file}".`,
          });
        }
        if (readsB.has(file)) {
          hazards.push({
            kind: 'RAW',
            nodeA: nodeA.id,
            nodeB: nodeB.id,
            filePath: file,
            description: `RAW hazard: "${nodeA.id}" writes "${file}" concurrently with "${nodeB.id}" reading it.`,
          });
        }
      }

      for (const file of readsA) {
        if (writesB.has(file)) {
          hazards.push({
            kind: 'WAR',
            nodeA: nodeA.id,
            nodeB: nodeB.id,
            filePath: file,
            description: `WAR hazard: "${nodeA.id}" reads "${file}" concurrently with "${nodeB.id}" writing it.`,
          });
        }
      }
    }
  }

  return {
    valid: hazards.length === 0,
    hazards,
    waves,
    cycleNodeIds,
  };
}

export function formatAgentCountTopologySummary(
  modeOrCount: 'dag' | number,
  maybeCount?: number,
): string {
  const rawCount = typeof modeOrCount === 'number' ? modeOrCount : (maybeCount ?? 1);
  const safeCount = clampTurnCount(rawCount);
  return `Forge DAG 노드 · 에이전트 ${String(safeCount)}명`;
}

export function detectPromptExecutionMode(
  rawPrompt: string,
  currentMode: ComposerExecutionMode,
): {
  readonly mode: ComposerExecutionMode;
  readonly requestedAgentCount: number | null;
} {
  const countMatch = AGENT_COUNT_REGEX.exec(rawPrompt);
  const parsedCount = countMatch?.[1] !== undefined ? clampTurnCount(Number(countMatch[1])) : null;
  if (currentMode === 'dag') {
    return { mode: 'dag', requestedAgentCount: parsedCount };
  }
  if (DAG_INTENT_REGEX.test(rawPrompt)) {
    return { mode: 'dag', requestedAgentCount: parsedCount };
  }
  return { mode: 'chat', requestedAgentCount: parsedCount };
}
