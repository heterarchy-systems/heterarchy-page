import type { AddDagRunMemberRequest, ComposerAgentSlotSpec, ComposerSlotRole } from '../api/types';

const CANONICAL_ROLE_HANDLE_RE =
  /^(coordinator|researcher|worker|reviewer|verifier|synthesizer|leader|team-lead|lead)(-\d+)?$/i;

export const COMPOSER_FIRST_CLASS_ROLES: readonly ComposerSlotRole[] = [
  'COORDINATOR',
  'RESEARCHER',
  'WORKER',
  'REVIEWER',
  'VERIFIER',
  'SYNTHESIZER',
];

export interface SlotRoleBadgeMeta {
  readonly role: ComposerSlotRole;
  readonly shortTag: string;
  readonly labelKo: string;
  readonly readOnly: boolean;
  readonly badgeClass: string;
}

export const SLOT_ROLE_BADGE_META: Readonly<Record<ComposerSlotRole, SlotRoleBadgeMeta>> = {
  COORDINATOR: {
    role: 'COORDINATOR',
    shortTag: 'COORD',
    labelKo: '총괄',
    readOnly: true,
    badgeClass: 'bg-[var(--secondary)] text-[var(--foreground)]',
  },
  RESEARCHER: {
    role: 'RESEARCHER',
    shortTag: 'RSCH',
    labelKo: '조사',
    readOnly: true,
    badgeClass: 'bg-[var(--debate-sky-soft)] text-[var(--debate-sky-ink)]',
  },
  WORKER: {
    role: 'WORKER',
    shortTag: 'WORK',
    labelKo: '구현',
    readOnly: false,
    badgeClass: 'bg-[var(--link-soft)] text-[var(--link)]',
  },
  REVIEWER: {
    role: 'REVIEWER',
    shortTag: 'REVW',
    labelKo: '리뷰',
    readOnly: true,
    badgeClass: 'bg-[var(--debate-lavender-soft)] text-[var(--debate-lavender-ink)]',
  },
  VERIFIER: {
    role: 'VERIFIER',
    shortTag: 'VERF',
    labelKo: '검증',
    readOnly: true,
    badgeClass: 'bg-[var(--success-soft)] text-[var(--success)]',
  },
  SYNTHESIZER: {
    role: 'SYNTHESIZER',
    shortTag: 'SYNT',
    labelKo: '종합',
    readOnly: true,
    badgeClass: 'bg-[var(--debate-butter-soft)] text-[var(--debate-butter-ink)]',
  },
  LEADER_CANDIDATE: {
    role: 'LEADER_CANDIDATE',
    shortTag: 'LEAD',
    labelKo: '리드',
    readOnly: false,
    badgeClass: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
  },
};

export function createComposerRoleRecord<T>(factory: () => T): Record<ComposerSlotRole, T> {
  return {
    COORDINATOR: factory(),
    RESEARCHER: factory(),
    WORKER: factory(),
    REVIEWER: factory(),
    VERIFIER: factory(),
    SYNTHESIZER: factory(),
    LEADER_CANDIDATE: factory(),
  };
}

export function createEmptyRoleKindCounts(): Record<AddDagRunMemberRequest['roleKind'], number> {
  return {
    coordinator: 0,
    researcher: 0,
    worker: 0,
    reviewer: 0,
    verifier: 0,
    synthesizer: 0,
    helper: 0,
    monitor: 0,
  };
}

export function formatCanonicalSlotRosterName(
  role: ComposerSlotRole,
  roleOrdinal: number,
  slotIndex: number,
): string {
  switch (role) {
    case 'COORDINATOR':
      return roleOrdinal === 1 ? 'coordinator' : `coordinator-${String(roleOrdinal)}`;
    case 'RESEARCHER':
      return `researcher-${String(roleOrdinal)}`;
    case 'REVIEWER':
      return `reviewer-${String(roleOrdinal)}`;
    case 'VERIFIER':
      return `verifier-${String(roleOrdinal)}`;
    case 'SYNTHESIZER':
      return `synthesizer-${String(roleOrdinal)}`;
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
        ...(nextRole === 'SYNTHESIZER' ? { allowSubagents: false } : {}),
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

function mapSlotRoleToDagRunRoleKind(
  slotRole: ComposerSlotRole,
  index: number,
  total: number,
  coordinatorCount: number,
): AddDagRunMemberRequest['roleKind'] {
  switch (slotRole) {
    case 'COORDINATOR':
      return coordinatorCount === 0 ? 'coordinator' : 'worker';
    case 'RESEARCHER':
      return 'researcher';
    case 'REVIEWER':
      return 'reviewer';
    case 'VERIFIER':
      return 'verifier';
    case 'SYNTHESIZER':
      return 'synthesizer';
    case 'LEADER_CANDIDATE':
      return index === 0 && coordinatorCount === 0 ? 'coordinator' : 'worker';
    case 'WORKER':
      return index === 0 && total === 1 && coordinatorCount === 0 ? 'coordinator' : 'worker';
  }
}

function formatCanonicalWireRoleHandle(
  role: AddDagRunMemberRequest['roleKind'],
  ordinal: number,
): string {
  if (role === 'coordinator') {
    return 'coordinator';
  }
  return `${role}-${String(ordinal)}`;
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
  const role = mapSlotRoleToDagRunRoleKind(slotRole, index, total, roleCounts.coordinator);
  roleCounts[role] += 1;
  const canonical = formatCanonicalWireRoleHandle(role, roleCounts[role]);
  const trimmed = rawRosterName.trim();
  const preferred =
    trimmed.length === 0 || CANONICAL_ROLE_HANDLE_RE.test(trimmed) ? canonical : trimmed;
  const rosterName = allocateUniqueRosterName(preferred, canonical, usedNames);
  return { role, rosterName };
}
