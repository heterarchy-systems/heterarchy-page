import type {
  ComposerAgentSlotSpec,
  ComposerSlotRole,
  ComposerSlotSelectionMode,
} from '../../api/types';
import {
  getModelCatalogSnapshot,
  requireLoadedModelCatalog,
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
  resolveSlotRosterName,
  type SlotRoleBadgeMeta,
} from '../../config/slotRosterRules';
import type { ComposerExecutionMode } from './composerTypes';
import {
  validateDagFileHazards,
  type DagFileHazard,
  type DagHazardKind,
  type DagHazardNodeInput,
  type DagHazardValidationResult,
} from './dagFileHazardValidator';
import {
  EXECUTION_AGENT_COUNT_OPTIONS,
  buildDefaultAgentSlots,
  clampModelEffect,
  clampTurnCount,
  computeRequiredVerifierQuorum,
  countRolesInList,
  defaultSlotObjective,
  isModelExcluded,
  recommendModelForSlotRole,
  resolveAllowedBenchmarkModel,
  resolveSlotAllowSubagents,
  type AutoModelRecommendation,
  type AutoModelSelectionContext,
} from './orchestrationSlotAssignment';

export {
  COMPOSER_FIRST_CLASS_ROLES,
  EXECUTION_AGENT_COUNT_OPTIONS,
  SLOT_ROLE_BADGE_META,
  applySlotRoleUpdate,
  buildDefaultAgentSlots,
  clampModelEffect,
  clampTurnCount,
  computeRequiredVerifierQuorum,
  isModelExcluded,
  recommendModelForSlotRole,
  resolveAllowedBenchmarkModel,
  validateDagFileHazards,
};
export type {
  AutoModelRecommendation,
  AutoModelSelectionContext,
  ComposerAgentSlotSpec,
  ComposerSlotRole,
  ComposerSlotSelectionMode,
  DagFileHazard,
  DagHazardKind,
  DagHazardNodeInput,
  DagHazardValidationResult,
  SlotRoleBadgeMeta,
};

const DAG_INTENT_REGEX = /(dag\s*모드|dag\s*mode|dag로|dag\s*오케스트레이션|오케스트레이션\s*모드)/i;
const AGENT_COUNT_REGEX = /(1[0-2]|[1-9])\s*(?:명|개)\s*(?:의\s*)?(?:에이전트|워커|노드)?/;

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
  const loaded = requireLoadedModelCatalog(catalog);
  const base = buildDefaultAgentSlots(
    count,
    loaded.defaultModel.id,
    loaded.defaultModel.defaultEffect,
    excludedModelIds,
    loaded,
  );
  return autoAssignAgentSlots(base, excludedModelIds, loaded);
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
  const catalog = requireLoadedModelCatalog(params.catalog ?? getModelCatalogSnapshot());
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

function resolveReconciledWriteFiles(
  existing: ComposerAgentSlotSpec | undefined,
  role: ComposerSlotRole,
  slotIndex: number,
  safeCount: number,
): readonly string[] {
  if (existing?.writeFiles !== undefined) {
    return existing.writeFiles;
  }
  const needsDefaultSlice = role === 'WORKER' || (safeCount === 1 && role === 'COORDINATOR');
  return needsDefaultSlice ? [`src/slice-${String(slotIndex)}`] : [];
}

interface ReconciledSlotBase {
  readonly slotIndex: number;
  readonly rosterName: string;
  readonly role: ComposerSlotRole;
  readonly roleOrdinal: number;
  readonly writeFiles: readonly string[];
  readonly objective: string;
  readonly allowSubagents: boolean;
}

interface ReconciledSlotTracking {
  readonly excludedModelIds: readonly string[] | undefined;
  readonly catalog: ModelCatalogSnapshot;
  readonly usedModelsByRole: Record<ComposerSlotRole, string[]>;
  readonly usedProvidersByRole: Record<ComposerSlotRole, ModelProviderFamilyTab[]>;
}

function buildReconciledAutoSlot(
  base: ReconciledSlotBase,
  tracking: ReconciledSlotTracking,
): ComposerAgentSlotSpec {
  const rec = recommendModelForSlotRole(base.role, {
    excludedModelIds: tracking.excludedModelIds,
    roleOrdinal: base.roleOrdinal,
    usedModelIds: tracking.usedModelsByRole[base.role],
    usedProvidersForRole: tracking.usedProvidersByRole[base.role],
    catalog: tracking.catalog,
  });
  tracking.usedModelsByRole[base.role].push(rec.model.id);
  tracking.usedProvidersByRole[base.role].push(rec.model.provider);
  return {
    slotIndex: base.slotIndex,
    rosterName: base.rosterName,
    role: base.role,
    provider: rec.model.provider,
    modelId: rec.model.id,
    effect: rec.effect,
    selectionMode: 'auto',
    selectionReason: rec.reason,
    writeFiles: base.writeFiles,
    objective: base.objective,
    allowSubagents: base.allowSubagents,
  };
}

function buildReconciledManualSlot(
  base: ReconciledSlotBase,
  existing: ComposerAgentSlotSpec,
  tracking: ReconciledSlotTracking,
): ComposerAgentSlotSpec {
  const modelStillAllowed = !isModelExcluded(existing.modelId, tracking.excludedModelIds);
  const resolvedManual = modelStillAllowed
    ? resolveAllowedBenchmarkModel(existing.modelId, tracking.excludedModelIds, tracking.catalog)
    : recommendModelForSlotRole(base.role, {
        excludedModelIds: tracking.excludedModelIds,
        roleOrdinal: base.roleOrdinal,
        usedModelIds: tracking.usedModelsByRole[base.role],
        usedProvidersForRole: tracking.usedProvidersByRole[base.role],
        catalog: tracking.catalog,
      }).model;
  const preferredEffect =
    existing.modelId === resolvedManual.id
      ? existing.effect
      : resolvedManual.recommendedEffects[base.role];
  const validEffect = clampModelEffect(resolvedManual, preferredEffect);
  tracking.usedModelsByRole[base.role].push(resolvedManual.id);
  tracking.usedProvidersByRole[base.role].push(resolvedManual.provider);
  return {
    slotIndex: base.slotIndex,
    rosterName: base.rosterName,
    role: base.role,
    provider: resolvedManual.provider,
    modelId: resolvedManual.id,
    effect: validEffect,
    ...(existing.selectionMode !== undefined ? { selectionMode: existing.selectionMode } : {}),
    writeFiles: base.writeFiles,
    objective: base.objective,
    allowSubagents: base.allowSubagents,
  };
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
  const tracking: ReconciledSlotTracking = {
    excludedModelIds,
    catalog,
    usedModelsByRole: createComposerRoleRecord<string[]>(() => []),
    usedProvidersByRole: createComposerRoleRecord<ModelProviderFamilyTab[]>(() => []),
  };

  const alignedExisting = alignExistingSlotsForTargetCount(currentSlots, safeCount);
  const plannedRoles: ComposerSlotRole[] = [];
  let plannedCoordinators = 0;
  for (let idx = 0; idx < fallbackDefaults.length; idx += 1) {
    const rawRole = alignedExisting[idx]?.role ?? fallbackDefaults[idx]?.role ?? 'WORKER';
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
    const role = enforceSingleCoordinatorRole(
      existing?.role ?? fallbackSlot.role,
      roleCounts.COORDINATOR > 0,
    );
    roleCounts[role] += 1;
    const roleOrdinal = roleCounts[role];
    const base: ReconciledSlotBase = {
      slotIndex,
      rosterName: resolveSlotRosterName({
        existingRosterName: existing?.rosterName,
        role,
        roleOrdinal,
        slotIndex,
        usedNames: usedRosterNames,
      }),
      role,
      roleOrdinal,
      writeFiles: resolveReconciledWriteFiles(existing, role, slotIndex, safeCount),
      objective:
        existing?.objective ?? defaultSlotObjective(role, roleOrdinal, totalRoleCounts[role]),
      allowSubagents: resolveSlotAllowSubagents(existing),
    };

    if (isReconciledSlotAuto(existing, idx, allAuto, downstreamAuto)) {
      return buildReconciledAutoSlot(base, tracking);
    }
    if (existing === undefined) {
      tracking.usedModelsByRole[role].push(fallbackSlot.modelId);
      tracking.usedProvidersByRole[role].push(fallbackSlot.provider);
      return {
        ...fallbackSlot,
        slotIndex: base.slotIndex,
        rosterName: base.rosterName,
        role: base.role,
        writeFiles: base.writeFiles,
        objective: base.objective,
        allowSubagents: false,
      };
    }
    return buildReconciledManualSlot(base, existing, tracking);
  });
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
