import type {
  ComposerAgentSlotSpec,
  ComposerSlotRole,
  ComposerSlotSelectionMode,
} from '../../api/types';
import {
  BENCHMARK_MODELS,
  canonicalizeBenchmarkModelId,
  DEFAULT_BENCHMARK_MODEL,
  migrateRetiredBenchmarkModelId,
  type BenchmarkModelSpec,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import {
  alignExistingSlotsForTargetCount,
  applySlotRoleUpdate,
  enforceSingleCoordinatorRole,
  formatCanonicalSlotRosterName,
  resolveSlotRosterName,
} from '../../config/slotRosterRules';
import type { ComposerExecutionMode } from './FloatingComposer';

export { applySlotRoleUpdate };
export type { ComposerAgentSlotSpec, ComposerSlotRole, ComposerSlotSelectionMode };

export const EXECUTION_AGENT_COUNT_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

const SWARM_INTENT_REGEX = /(스웜\s*모드|스웜으로|스웜\s*리서치|swarm\s*모드|swarm\s*mode|swarm으로)/i;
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
 * (`required_verifier_quorum = ceil(authors / 4).max(1)` per Heterarchy Swarm Harness #138).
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
 * allowed model in `BENCHMARK_MODELS` (or `DEFAULT_BENCHMARK_MODEL` if all are excluded).
 */
export function resolveAllowedBenchmarkModel(
  preferredModelId: string,
  excludedModelIds?: readonly string[],
): BenchmarkModelSpec {
  const canonicalPreferred = migrateRetiredBenchmarkModelId(preferredModelId);
  const exact = BENCHMARK_MODELS.find((m) => m.id === canonicalPreferred);
  if (exact !== undefined && !isModelExcluded(exact.id, excludedModelIds)) {
    return exact;
  }
  const firstAllowed = BENCHMARK_MODELS.find((m) => !isModelExcluded(m.id, excludedModelIds));
  return firstAllowed ?? exact ?? DEFAULT_BENCHMARK_MODEL;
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
    case 'VERIFIER':
      return 'Independently verify GateProof (exit_code == 0), preimage manifests, converged diff digest, and scoped minimal tests for modified crates/files only (never blind make test or cargo test --workspace).';
    case 'LEADER_CANDIDATE':
      return `Lead tactical slice #${String(roleOrdinal)} and coordinate peer handoffs.`;
    case 'WORKER':
      return totalRoleCount === 1
        ? "Implement the complete planned changes from @coordinator's specification within declared write_files scope and verify only modified crates/files with targeted tests (never blind make test or cargo test --workspace)."
        : `Execute @worker-${String(roleOrdinal)}'s assigned slice (#${String(roleOrdinal)} of ${String(totalRoleCount)}) from @coordinator's specification within declared write_files scope and verify only modified crates/files with targeted tests (never blind make test or cargo test --workspace).`;
  }
}

function countRolesInList(roles: readonly ComposerSlotRole[]): Record<ComposerSlotRole, number> {
  const totals: Record<ComposerSlotRole, number> = {
    COORDINATOR: 0,
    WORKER: 0,
    VERIFIER: 0,
    LEADER_CANDIDATE: 0,
  };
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
): ComposerAgentSlotSpec[] {
  const safeCount = clampTurnCount(count);
  const resolvedModel = resolveAllowedBenchmarkModel(defaultModelId, excludedModelIds);
  const resolvedEffect = clampModelEffect(resolvedModel, defaultEffect);
  const roles = defaultRoleDistribution(safeCount);
  const totalRoleCounts = countRolesInList(roles);

  const roleCounts: Record<ComposerSlotRole, number> = {
    COORDINATOR: 0,
    WORKER: 0,
    VERIFIER: 0,
    LEADER_CANDIDATE: 0,
  };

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
}

function roleLabelKorean(role: ComposerSlotRole): string {
  switch (role) {
    case 'COORDINATOR':
      return '총괄';
    case 'LEADER_CANDIDATE':
      return '전술 리드';
    case 'VERIFIER':
      return '독립 검증';
    case 'WORKER':
      return '구현 워커';
  }
}

/**
 * Recommends the best allowed model and native reasoning effect for a slot's `role`
 * based on declarative model characteristics (`roleAffinity`, `recommendedEffects`, `strengthLabel`).
 *
 * - Strictly skips models in `excludedModelIds`.
 * - For `VERIFIER`: prefers cross-provider adversarial independence when multiple verifiers exist.
 * - For `WORKER`: distributes across top implementation specialists to balance strengths.
 */
export function recommendModelForSlotRole(
  role: ComposerSlotRole,
  context: AutoModelSelectionContext = {},
): AutoModelRecommendation {
  const allowed = BENCHMARK_MODELS.filter(
    (m) => !isModelExcluded(m.id, context.excludedModelIds),
  );
  const pool = allowed.length > 0 ? allowed : [DEFAULT_BENCHMARK_MODEL];

  const ranked = [...pool].sort((a, b) => {
    const scoreDiff = b.roleAffinity[role] - a.roleAffinity[role];
    if (scoreDiff !== 0) {
      return scoreDiff;
    }
    return a.id.localeCompare(b.id);
  });

  const bestModel = ranked[0] ?? DEFAULT_BENCHMARK_MODEL;
  const bestScore = bestModel.roleAffinity[role];
  const usedModelSet = new Set(context.usedModelIds ?? []);
  const usedRoleProviders = new Set(context.usedProvidersForRole ?? []);
  let chosen = bestModel;
  let diversityApplied = false;

  if (role === 'VERIFIER' && (context.roleOrdinal ?? 1) > 1) {
    // Prefer a high-affinity verifier from a distinct provider for cross-provider adversarial review
    const crossProviderCandidate = ranked.find(
      (m) =>
        m.roleAffinity.VERIFIER >= Math.max(82, bestScore - 14) &&
        !usedRoleProviders.has(m.provider) &&
        !usedModelSet.has(m.id),
    );
    const distinctVerifier =
      crossProviderCandidate ??
      ranked.find(
        (m) =>
          m.roleAffinity.VERIFIER >= Math.max(80, bestScore - 16) && !usedModelSet.has(m.id),
      );
    if (distinctVerifier !== undefined) {
      chosen = distinctVerifier;
      diversityApplied = crossProviderCandidate !== undefined;
    }
  } else if (role === 'WORKER') {
    // Distribute workers across top implementation specialists within 14 affinity points of the best
    const specialistPool = ranked.filter(
      (m) => m.roleAffinity.WORKER >= Math.max(82, bestScore - 14),
    );
    if (specialistPool.length > 1) {
      const unusedSpecialist = specialistPool.find((m) => !usedModelSet.has(m.id));
      if (unusedSpecialist !== undefined) {
        chosen = unusedSpecialist;
      } else {
        const ordinalIdx = Math.max(0, (context.roleOrdinal ?? 1) - 1);
        chosen = specialistPool[ordinalIdx % specialistPool.length] ?? bestModel;
      }
    }
  } else if (role === 'LEADER_CANDIDATE' && (context.roleOrdinal ?? 1) > 1) {
    const distinctLeader = ranked.find(
      (m) =>
        m.roleAffinity.LEADER_CANDIDATE >= Math.max(84, bestScore - 12) &&
        !usedModelSet.has(m.id),
    );
    if (distinctLeader !== undefined) {
      chosen = distinctLeader;
    }
  }

  const preferredEffect = chosen.recommendedEffects[role] ?? chosen.defaultEffect;
  const effect = clampModelEffect(chosen, preferredEffect);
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
): ComposerAgentSlotSpec[] {
  const roleCounts: Record<ComposerSlotRole, number> = {
    COORDINATOR: 0,
    WORKER: 0,
    VERIFIER: 0,
    LEADER_CANDIDATE: 0,
  };
  const usedModelsByRole: Record<ComposerSlotRole, string[]> = {
    COORDINATOR: [],
    WORKER: [],
    VERIFIER: [],
    LEADER_CANDIDATE: [],
  };
  const usedProvidersByRole: Record<ComposerSlotRole, ModelProviderFamilyTab[]> = {
    COORDINATOR: [],
    WORKER: [],
    VERIFIER: [],
    LEADER_CANDIDATE: [],
  };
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
): ComposerAgentSlotSpec[] {
  const base = buildDefaultAgentSlots(
    count,
    DEFAULT_BENCHMARK_MODEL.id,
    DEFAULT_BENCHMARK_MODEL.defaultEffect,
    excludedModelIds,
  );
  return autoAssignAgentSlots(base, excludedModelIds);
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
): ComposerAgentSlotSpec[] {
  const autoSlots = buildAutoAgentSlots(count, excludedModelIds);
  const coordinatorModel = resolveAllowedBenchmarkModel(coordinatorModelId, excludedModelIds);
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
}): readonly ComposerAgentSlotSpec[] {
  if (params.savedSlots !== undefined) {
    return params.savedSlots;
  }
  if (params.defaultSlots.length > 0) {
    return params.defaultSlots;
  }
  return buildCoordinatorLedAutoDagSlots(
    params.count,
    DEFAULT_BENCHMARK_MODEL.id,
    DEFAULT_BENCHMARK_MODEL.defaultEffect,
    params.excludedModelIds,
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
): ComposerAgentSlotSpec[] {
  const safeCount = clampTurnCount(targetCount);
  const allAuto = areAllSlotsAutoSelected(currentSlots);
  const downstreamAuto = areDownstreamSlotsAuto(currentSlots);
  const fallbackDefaults = allAuto
    ? buildAutoAgentSlots(safeCount, excludedModelIds)
    : buildDefaultAgentSlots(safeCount, defaultModelId, defaultEffect, excludedModelIds);

  const roleCounts: Record<ComposerSlotRole, number> = {
    COORDINATOR: 0,
    WORKER: 0,
    VERIFIER: 0,
    LEADER_CANDIDATE: 0,
  };
  const usedModelsByRole: Record<ComposerSlotRole, string[]> = {
    COORDINATOR: [],
    WORKER: [],
    VERIFIER: [],
    LEADER_CANDIDATE: [],
  };
  const usedProvidersByRole: Record<ComposerSlotRole, ModelProviderFamilyTab[]> = {
    COORDINATOR: [],
    WORKER: [],
    VERIFIER: [],
    LEADER_CANDIDATE: [],
  };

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
      ? resolveAllowedBenchmarkModel(existing.modelId, excludedModelIds)
      : recommendModelForSlotRole(role, {
          excludedModelIds,
          roleOrdinal,
          usedModelIds: usedModelsByRole[role],
          usedProvidersForRole: usedProvidersByRole[role],
        }).model;
    const validEffect = clampModelEffect(
      resolvedManual,
      existing.modelId === resolvedManual.id
        ? existing.effect
        : (resolvedManual.recommendedEffects[role] ?? defaultEffect),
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

function isSafeRepoRelativePath(rawPath: string): boolean {
  const trimmed = rawPath.trim();
  if (trimmed.length === 0) {
    return false;
  }
  if (trimmed.startsWith('/') || trimmed.startsWith('\\') || /^[a-zA-Z]:/.test(trimmed)) {
    return false;
  }
  const segments = trimmed.split(/[\\/]+/);
  for (const segment of segments) {
    if (segment === '..' || segment === '.git') {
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

export interface OrchestrationHarnessPromptParams {
  readonly goalPrompt: string;
  readonly slots: readonly ComposerAgentSlotSpec[];
  readonly maxAgents?: number | undefined;
  readonly coordinator?:
    | {
        readonly provider: ModelProviderFamilyTab;
        readonly modelId: string;
        readonly effect: string;
      }
    | undefined;
  readonly excludedModelIds?: readonly string[];
  readonly verifyCommand?: string;
}

/**
 * Generates the Heterarchy topological DAG prompt contract.
 */
export function buildHeterarchyDagHarnessPrompt(
  params: OrchestrationHarnessPromptParams,
): string {
  const { goalPrompt, slots, excludedModelIds = [], verifyCommand = 'npx vitest run' } = params;
  const excludedSummary =
    excludedModelIds.length > 0 ? excludedModelIds.join(', ') : 'NONE';
  const slotLines = slots.map((slot) => {
    const scopeFiles =
      slot.writeFiles !== undefined && slot.writeFiles.length > 0
        ? slot.writeFiles.join(', ')
        : '(read-only / gate verification)';
    return `- Slot #${String(slot.slotIndex).padStart(2, '0')} @${slot.rosterName} [${slot.role}] -> ${slot.provider}:${slot.modelId} (effect=${slot.effect}) | write_files: ${scopeFiles}`;
  });

  return [
    '[HETERARCHY DAG HARNESS CONTRACT]',
    `TASK: ${goalPrompt.trim()}`,
    `DELIVERABLE: Topological wave execution across ${String(slots.length)} bounded DAG node slot(s) with transactional preimage SHA-256 / BLAKE3 manifests.`,
    'SCOPE:',
    '  - Every node MUST declare disjoint repo-relative `write_files` and explicit `read_files`.',
    '  - Concurrent/unordered waves MUST have zero WAW (write ∩ write), RAW (write ∩ read), WAR (read ∩ write), or CodeGraph 1-hop symbol footprint overlap.',
    `VERIFY: ${verifyCommand} (GateProof requires executed == true && exit_code == 0 && stdout_digest != null).`,
    '  - SCOPED MINIMAL VERIFICATION: Run targeted crate/package/file checks and tests ONLY for modified modules/files (e.g. `cargo check --locked -p <crate>`, `cargo test --locked -p <crate> --lib <filter>`, targeted `vitest`/`pytest`). NEVER run blind monorepo `make test`, `make ci`, `cargo test --workspace`, or `--all-targets` unless explicitly requested by the user.',
    'STOP WHEN:',
    '  - Process exit yields NodeState::Stopped ONLY.',
    '  - Transition to NodeState::Verified requires terminal receipt, out_of_scope_writes == 0, dirty_read_files == 0, preimage_sha256 match, and GateProof::passed().',
    '  - DAG-level Settled requires every node Verified plus canonical dag.settle manifest reconciliation.',
    'BOUNDED HANDOFF:',
    '  - Downstream waves inherit cumulative verified worktree files plus machine-verified `system_facts` (actual_model, changed_files, pre_manifest_digest, post_manifest_digest, gate <= 32 KiB) separated from `agent_report` (<= 2 KiB).',
    `EXCLUDED_MODELS (HARD MECHANICAL BLOCK): ${excludedSummary}`,
    '  - No node, coordinator, or failover path may spawn, switch to, or recommend any model in EXCLUDED_MODELS.',
    'ASSIGNED DAG SLOT ROSTER:',
    ...slotLines,
  ].join('\n');
}

export function formatAgentCountTopologySummary(mode: 'dag' | 'swarm', count: number): string {
  const safeCount = clampTurnCount(count);
  if (mode === 'dag') {
    return `Forge DAG 노드 · 에이전트 ${String(safeCount)}명`;
  }
  return `최대 ${String(safeCount)}명 · 자율 편성`;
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
  if (currentMode === 'dag' || currentMode === 'swarm') {
    return { mode: currentMode, requestedAgentCount: parsedCount };
  }
  if (SWARM_INTENT_REGEX.test(rawPrompt)) {
    return { mode: 'swarm', requestedAgentCount: parsedCount };
  }
  if (DAG_INTENT_REGEX.test(rawPrompt)) {
    return { mode: 'dag', requestedAgentCount: parsedCount };
  }
  return { mode: 'chat', requestedAgentCount: parsedCount };
}
