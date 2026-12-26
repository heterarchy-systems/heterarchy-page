/**
 * Shared reactive store for Discussion Triad seat persona assignments (`a`, `moderator`, `b`)
 * and Moderator-assigned skill IDs (`moderatorSkillIds`), keeping `SettingsView` and
 * `DiscussionRoom` synchronized across views and restarts.
 */

import { useSyncExternalStore } from 'react';
import { expectRecord } from '../../shared/decode';
import type { DiscussionExtraDebaterRole, DiscussionPersonaItem } from '../api/types';

export const DISCUSSION_SEAT_PERSONAS_STORAGE_KEY = 'heterarchy:discussion-seat-personas:v1';

export type TriadSeatRole = 'a' | 'moderator' | 'b' | 'c' | 'd' | 'e';

const PARTICIPANT_SEAT_TO_ROLE: Readonly<Record<string, TriadSeatRole>> = {
  'seat-1': 'a',
  a: 'a',
  'seat-2': 'b',
  b: 'b',
  'seat-3': 'c',
  c: 'c',
  'seat-4': 'd',
  d: 'd',
  'seat-5': 'e',
  e: 'e',
  moderator: 'moderator',
};

export interface DiscussionSeatPersonaIdsMap {
  readonly a: string | null;
  readonly moderator: string | null;
  readonly b: string | null;
  readonly c?: string | null | undefined;
  readonly d?: string | null | undefined;
  readonly e?: string | null | undefined;
}

export interface DiscussionPersonaAssignmentsSnapshot {
  readonly seatPersonaIds: DiscussionSeatPersonaIdsMap;
  readonly triadPersonaId: string | null;
  readonly moderatorSkillIds: readonly string[];
  readonly moderatorSystemPromptId?: string | null | undefined;
}

const EMPTY_ASSIGNMENTS: DiscussionPersonaAssignmentsSnapshot = {
  seatPersonaIds: { a: null, moderator: null, b: null },
  triadPersonaId: null,
  moderatorSkillIds: [],
  moderatorSystemPromptId: null,
};

function readNormalizedOptionalId(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeSkillId(raw: string): string {
  return raw.trim().replace(/^\$+/, '');
}

function readNormalizedSkillIds(value: unknown): readonly string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string') {
      continue;
    }
    const cleaned = normalizeSkillId(entry);
    if (cleaned.length > 0 && !seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  }
  return out;
}

function readRawAssignmentsStorage(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage.getItem(DISCUSSION_SEAT_PERSONAS_STORAGE_KEY);
  } catch {
    return null;
  }
}

function readPersistedAssignments(raw: string | null): DiscussionPersonaAssignmentsSnapshot {
  if (raw === null || raw.trim().length === 0) {
    return EMPTY_ASSIGNMENTS;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    const rec = expectRecord(parsed, 'discussionPersonaAssignments');
    const seatsRaw =
      rec.seatPersonaIds !== undefined ? expectRecord(rec.seatPersonaIds, 'seats') : {};
    const seatC = readNormalizedOptionalId(seatsRaw.c);
    const seatD = readNormalizedOptionalId(seatsRaw.d);
    const seatE = readNormalizedOptionalId(seatsRaw.e);
    return {
      seatPersonaIds: {
        a: readNormalizedOptionalId(seatsRaw.a),
        moderator: readNormalizedOptionalId(seatsRaw.moderator),
        b: readNormalizedOptionalId(seatsRaw.b),
        ...(seatC !== null ? { c: seatC } : {}),
        ...(seatD !== null ? { d: seatD } : {}),
        ...(seatE !== null ? { e: seatE } : {}),
      },
      triadPersonaId: readNormalizedOptionalId(rec.triadPersonaId),
      moderatorSkillIds: readNormalizedSkillIds(rec.moderatorSkillIds),
      moderatorSystemPromptId: readNormalizedOptionalId(rec.moderatorSystemPromptId),
    };
  } catch {
    return EMPTY_ASSIGNMENTS;
  }
}

function writePersistedAssignments(snapshot: DiscussionPersonaAssignmentsSnapshot): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const isAllEmpty =
    snapshot.seatPersonaIds.a === null &&
    snapshot.seatPersonaIds.moderator === null &&
    snapshot.seatPersonaIds.b === null &&
    (snapshot.seatPersonaIds.c ?? null) === null &&
    (snapshot.seatPersonaIds.d ?? null) === null &&
    (snapshot.seatPersonaIds.e ?? null) === null &&
    snapshot.triadPersonaId === null &&
    snapshot.moderatorSkillIds.length === 0 &&
    (snapshot.moderatorSystemPromptId ?? null) === null;
  try {
    if (isAllEmpty) {
      window.localStorage.removeItem(DISCUSSION_SEAT_PERSONAS_STORAGE_KEY);
      return null;
    }
    const serialized = JSON.stringify(snapshot);
    window.localStorage.setItem(DISCUSSION_SEAT_PERSONAS_STORAGE_KEY, serialized);
    return serialized;
  } catch {
    return null;
  }
}

export class DiscussionPersonaAssignmentsStore {
  private snapshot: DiscussionPersonaAssignmentsSnapshot;
  private lastSerializedJson: string | null;
  private readonly listeners = new Set<() => void>();

  public constructor() {
    const raw = readRawAssignmentsStorage();
    this.snapshot = readPersistedAssignments(raw);
    this.lastSerializedJson = raw;
  }

  public readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public readonly getSnapshot = (): DiscussionPersonaAssignmentsSnapshot => {
    this.reconcileStorageState();
    return this.snapshot;
  };

  public setSeatPersona(role: TriadSeatRole, personaId: string | null): void {
    this.reconcileStorageState();
    const normalized = personaId !== null && personaId.trim().length > 0 ? personaId.trim() : null;
    if (
      this.snapshot.seatPersonaIds[role] === normalized &&
      this.snapshot.triadPersonaId === null
    ) {
      return;
    }
    this.snapshot = {
      ...this.snapshot,
      seatPersonaIds: {
        ...this.snapshot.seatPersonaIds,
        [role]: normalized,
      },
      triadPersonaId: null,
    };
    this.lastSerializedJson = writePersistedAssignments(this.snapshot);
    this.emit();
  }

  public applyTriadPersona(
    triad: DiscussionPersonaItem,
    catalog: readonly DiscussionPersonaItem[],
  ): void {
    this.reconcileStorageState();
    if (this.snapshot.triadPersonaId === triad.personaId) {
      this.snapshot = {
        ...this.snapshot,
        seatPersonaIds: { a: null, moderator: null, b: null },
        triadPersonaId: null,
      };
      this.lastSerializedJson = writePersistedAssignments(this.snapshot);
      this.emit();
      return;
    }
    const resolveSeat = (seatValue: string | undefined): string | null => {
      if (seatValue === undefined || seatValue.trim().length === 0) {
        return null;
      }
      const trimmed = seatValue.trim();
      return catalog.some((item) => item.personaId === trimmed) ? trimmed : null;
    };
    const resolvedC = resolveSeat(triad.seats?.c ?? undefined);
    const resolvedD = resolveSeat(triad.seats?.d ?? undefined);
    const resolvedE = resolveSeat(triad.seats?.e ?? undefined);
    this.snapshot = {
      ...this.snapshot,
      seatPersonaIds: {
        a: resolveSeat(triad.seats?.a),
        moderator: resolveSeat(triad.seats?.moderator),
        b: resolveSeat(triad.seats?.b),
        ...(resolvedC !== null ? { c: resolvedC } : {}),
        ...(resolvedD !== null ? { d: resolvedD } : {}),
        ...(resolvedE !== null ? { e: resolvedE } : {}),
      },
      triadPersonaId: triad.personaId,
    };
    this.lastSerializedJson = writePersistedAssignments(this.snapshot);
    this.emit();
  }

  public removeModeratorSkill(rawSkillId: string): void {
    this.reconcileStorageState();
    const cleaned = normalizeSkillId(rawSkillId);
    if (cleaned.length === 0 || !this.snapshot.moderatorSkillIds.includes(cleaned)) {
      return;
    }
    this.snapshot = {
      ...this.snapshot,
      moderatorSkillIds: this.snapshot.moderatorSkillIds.filter((id) => id !== cleaned),
    };
    this.lastSerializedJson = writePersistedAssignments(this.snapshot);
    this.emit();
  }

  public setModeratorSkills(rawSkills: readonly string[]): void {
    this.reconcileStorageState();
    const nextSkills = readNormalizedSkillIds(rawSkills);
    if (
      nextSkills.length === this.snapshot.moderatorSkillIds.length &&
      nextSkills.every((id, idx) => this.snapshot.moderatorSkillIds[idx] === id)
    ) {
      return;
    }
    this.snapshot = {
      ...this.snapshot,
      moderatorSkillIds: nextSkills,
    };
    this.lastSerializedJson = writePersistedAssignments(this.snapshot);
    this.emit();
  }

  public setParticipantPersona(participantId: string, personaId: string | null): void {
    const role = PARTICIPANT_SEAT_TO_ROLE[participantId.trim()];
    if (role === undefined) {
      return;
    }
    this.setSeatPersona(role, personaId);
  }

  public compactRemovedExtraSeat(
    removedRole: DiscussionExtraDebaterRole,
    activeExtrasBefore: readonly DiscussionExtraDebaterRole[],
  ): void {
    this.reconcileStorageState();
    const surviving = activeExtrasBefore.filter((role) => role !== removedRole);
    const compactedValues = surviving.map((role) => this.snapshot.seatPersonaIds[role] ?? null);
    const nextSeatIds: DiscussionSeatPersonaIdsMap = {
      a: this.snapshot.seatPersonaIds.a,
      moderator: this.snapshot.seatPersonaIds.moderator,
      b: this.snapshot.seatPersonaIds.b,
      ...(compactedValues[0] !== undefined && compactedValues[0] !== null
        ? { c: compactedValues[0] }
        : {}),
      ...(compactedValues[1] !== undefined && compactedValues[1] !== null
        ? { d: compactedValues[1] }
        : {}),
    };
    this.snapshot = {
      ...this.snapshot,
      seatPersonaIds: nextSeatIds,
      triadPersonaId: null,
    };
    this.lastSerializedJson = writePersistedAssignments(this.snapshot);
    this.emit();
  }

  public setModeratorSystemPrompt(promptId: string | null): void {
    this.reconcileStorageState();
    const normalized = readNormalizedOptionalId(promptId);
    if ((this.snapshot.moderatorSystemPromptId ?? null) === normalized) {
      return;
    }
    this.snapshot = {
      ...this.snapshot,
      moderatorSystemPromptId: normalized,
    };
    this.lastSerializedJson = writePersistedAssignments(this.snapshot);
    this.emit();
  }

  public evictDeletedPersona(personaId: string): void {
    this.reconcileStorageState();
    const { seatPersonaIds, triadPersonaId } = this.snapshot;
    const evicted: {
      a: string | null;
      moderator: string | null;
      b: string | null;
      c?: string | null | undefined;
      d?: string | null | undefined;
      e?: string | null | undefined;
    } = {
      a: seatPersonaIds.a,
      moderator: seatPersonaIds.moderator,
      b: seatPersonaIds.b,
    };
    let changed = triadPersonaId === personaId;
    for (const role of ['a', 'moderator', 'b'] as const) {
      if (seatPersonaIds[role] === personaId) {
        evicted[role] = null;
        changed = true;
      }
    }
    for (const extra of ['c', 'd', 'e'] as const) {
      const existing = seatPersonaIds[extra] ?? null;
      if (existing === personaId) {
        changed = true;
      } else if (existing !== null) {
        evicted[extra] = existing;
      }
    }
    if (!changed) {
      return;
    }
    this.snapshot = {
      ...this.snapshot,
      seatPersonaIds: evicted,
      triadPersonaId: triadPersonaId === personaId ? null : triadPersonaId,
    };
    this.lastSerializedJson = writePersistedAssignments(this.snapshot);
    this.emit();
  }

  private reconcileStorageState(): void {
    if (typeof window === 'undefined') {
      return;
    }
    const currentRaw = readRawAssignmentsStorage();
    if (currentRaw === this.lastSerializedJson) {
      return;
    }
    this.snapshot = readPersistedAssignments(currentRaw);
    this.lastSerializedJson = currentRaw;
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const defaultDiscussionPersonaAssignmentsStore = new DiscussionPersonaAssignmentsStore();

export function useDiscussionPersonaAssignments(
  store: DiscussionPersonaAssignmentsStore = defaultDiscussionPersonaAssignmentsStore,
): DiscussionPersonaAssignmentsSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
