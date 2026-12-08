import type { AddDagRunMemberRequest, ComposerAgentSlotSpec, ComposerSlotRole } from '../api/types';

const CANONICAL_ROLE_HANDLE_RE = /^(coordinator|worker|verifier|leader|team-lead|lead)(-\d+)?$/i;

export function formatCanonicalSlotRosterName(
  role: ComposerSlotRole,
  roleOrdinal: number,
  slotIndex: number,
): string {
  switch (role) {
    case 'COORDINATOR':
      return roleOrdinal === 1 ? 'coordinator' : `coordinator-${String(roleOrdinal)}`;
    case 'VERIFIER':
      return `verifier-${String(roleOrdinal)}`;
    case 'LEADER_CANDIDATE':
      return `leader-${String(roleOrdinal)}`;
    case 'WORKER':
      return `worker-${String(roleOrdinal || slotIndex)}`;
  }
}

export function allocateUniqueRosterName(
  preferred: string,
  fallbackBase: string,
  usedNames: Set<string>,
): string {
  const raw = preferred.trim().length > 0 ? preferred.trim() : fallbackBase;
  const lowerRaw = raw.toLowerCase();
  if (!usedNames.has(lowerRaw)) {
    usedNames.add(lowerRaw);
    return raw;
  }
  const stem = raw.replace(/-\d+$/, '');
  let suffix = 2;
  while (usedNames.has(`${stem}-${String(suffix)}`.toLowerCase())) {
    suffix += 1;
  }
  const resolved = `${stem}-${String(suffix)}`;
  usedNames.add(resolved.toLowerCase());
  return resolved;
}

export function resolveSlotRosterName(params: {
  readonly existingRosterName: string | undefined;
  readonly role: ComposerSlotRole;
  readonly roleOrdinal: number;
  readonly slotIndex: number;
  readonly usedNames: Set<string>;
}): string {
  const { existingRosterName, role, roleOrdinal, slotIndex, usedNames } = params;
  const canonical = formatCanonicalSlotRosterName(role, roleOrdinal, slotIndex);
  const trimmed = existingRosterName?.trim() ?? '';
  const preferred =
    trimmed.length === 0 || CANONICAL_ROLE_HANDLE_RE.test(trimmed) ? canonical : trimmed;
  return allocateUniqueRosterName(preferred, canonical, usedNames);
}

export function enforceSingleCoordinatorRole(
  role: ComposerSlotRole,
  hasCoordinatorAlready: boolean,
): ComposerSlotRole {
  return role === 'COORDINATOR' && hasCoordinatorAlready ? 'WORKER' : role;
}

function splitTrailingVerifiers<TSlot extends { readonly role: ComposerSlotRole }>(
  slots: readonly TSlot[],
): {
  readonly leading: readonly TSlot[];
  readonly trailingVerifiers: readonly TSlot[];
} {
  let splitIdx = slots.length;
  while (splitIdx > 1 && slots[splitIdx - 1]?.role === 'VERIFIER') {
    splitIdx -= 1;
  }
  return {
    leading: slots.slice(0, splitIdx),
    trailingVerifiers: slots.slice(splitIdx),
  };
}

/**
 * Aligns `currentSlots` to `targetCount` while keeping trailing `VERIFIER` slots at Stage 3:
 * - Same length (`N === targetCount`): 1:1 index alignment (preserves manual multi-verifier or custom layouts).
 * - Growing (`N < targetCount`): keeps leading (`COORDINATOR` + `WORKER`) slots at the front, inserts `undefined`
 *   placeholders in the middle so newly added slots become `WORKER`s (or extra `VERIFIER`s per defaults), and
 *   keeps existing trailing `VERIFIER` slots anchored at the end.
 * - Shrinking (`N > targetCount`): retains leading slots plus the final `VERIFIER` when `targetCount >= 2`.
 */
export function alignExistingSlotsForTargetCount(
  currentSlots: readonly ComposerAgentSlotSpec[],
  targetCount: number,
): readonly (ComposerAgentSlotSpec | undefined)[] {
  if (currentSlots.length === 0) {
    return Array.from({ length: targetCount }, () => undefined);
  }
  if (currentSlots.length === targetCount) {
    return currentSlots;
  }
  const { leading, trailingVerifiers } = splitTrailingVerifiers(currentSlots);
  if (currentSlots.length < targetCount) {
    const gapCount = targetCount - leading.length - trailingVerifiers.length;
    const gap = Array.from({ length: Math.max(0, gapCount) }, () => undefined);
    return [...leading, ...gap, ...trailingVerifiers].slice(0, targetCount);
  }
  if (targetCount === 1 || trailingVerifiers.length === 0) {
    return currentSlots.slice(0, targetCount);
  }
  const keptVerifiers = trailingVerifiers.slice(
    Math.max(0, trailingVerifiers.length - Math.min(trailingVerifiers.length, Math.max(1, targetCount - leading.length))),
  );
  const leadingBudget = Math.max(1, targetCount - keptVerifiers.length);
  const trimmedLeading = leading.slice(0, leadingBudget);
  const neededVerifiers = targetCount - trimmedLeading.length;
  return [
    ...trimmedLeading,
    ...trailingVerifiers.slice(Math.max(0, trailingVerifiers.length - neededVerifiers)),
  ];
}

/**
 * Updates one slot's role in UI state. Because Orchestration SQLite enforces at most one
 * `COORDINATOR` per DAG run (`ops_dag_run_members_coordinator_idx`), assigning `COORDINATOR`
 * to `targetSlotIndex` demotes any previous `COORDINATOR` slot to `WORKER`.
 */
export function applySlotRoleUpdate(
  slots: readonly ComposerAgentSlotSpec[],
  targetSlotIndex: number,
  nextRole: ComposerSlotRole,
): readonly ComposerAgentSlotSpec[] {
  return slots.map((slot): ComposerAgentSlotSpec => {
    if (slot.slotIndex === targetSlotIndex) {
      return {
        ...slot,
        role: nextRole,
        rosterName: '',
        writeFiles: nextRole === 'WORKER' ? [`src/slice-${String(slot.slotIndex)}`] : [],
      };
    }
    if (nextRole === 'COORDINATOR' && slot.role === 'COORDINATOR') {
      return {
        ...slot,
        role: 'WORKER',
        rosterName: '',
        writeFiles: [`src/slice-${String(slot.slotIndex)}`],
      };
    }
    return slot;
  });
}

export function normalizeDagRunRosterEntry(params: {
  readonly slotRole: ComposerSlotRole;
  readonly rawRosterName: string;
  readonly index: number;
  readonly total: number;
  readonly roleCounts: Record<AddDagRunMemberRequest['roleKind'], number>;
  readonly usedNames: Set<string>;
}): {
  readonly role: AddDagRunMemberRequest['roleKind'];
  readonly rosterName: string;
} {
  const { slotRole, rawRosterName, index, total, roleCounts, usedNames } = params;
  let role: AddDagRunMemberRequest['roleKind'] = 'worker';
  if (slotRole === 'COORDINATOR') {
    role = roleCounts.coordinator === 0 ? 'coordinator' : 'worker';
  } else if (slotRole === 'VERIFIER') {
    role = 'verifier';
  } else if (slotRole === 'LEADER_CANDIDATE') {
    role = index === 0 && roleCounts.coordinator === 0 ? 'coordinator' : 'worker';
  } else if (index === 0 && total === 1 && roleCounts.coordinator === 0) {
    role = 'coordinator';
  }

  roleCounts[role] += 1;
  const ordinal = roleCounts[role];
  const canonical =
    role === 'coordinator'
      ? 'coordinator'
      : role === 'verifier'
        ? `verifier-${String(ordinal)}`
        : `worker-${String(ordinal)}`;
  const trimmed = rawRosterName.trim();
  const preferred =
    trimmed.length === 0 || CANONICAL_ROLE_HANDLE_RE.test(trimmed) ? canonical : trimmed;
  const rosterName = allocateUniqueRosterName(preferred, canonical, usedNames);
  return { role, rosterName };
}
