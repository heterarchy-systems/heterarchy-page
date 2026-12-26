import type {
  CliToolKey,
  DiscussionDebaterRole,
  DiscussionExtraDebaterRole,
  DiscussionHarnessRole,
  DiscussionModelsSpec,
  DiscussionRequestedPersonas,
  DiscussionRound1Mode,
} from '../../api/types';
import { pickReplacementUsableModel, type ModelAvailability } from '../../config/modelAvailability';
import {
  requireLoadedModelCatalog,
  type BenchmarkModelSpec,
  type ModelCatalogSnapshot,
} from '../../config/modelCatalog';
import type { DiscussionSeatPersonaIdsMap } from '../../stores/discussionPersonaAssignmentsStore';
import {
  createDefaultSeatAssistantConfig,
  type DiscussionAssistantsMap,
  type DiscussionSeatAssistantConfig,
} from './discussionAssistantConfig';
import { clampModelEffect } from './orchestrationPromptBuilders';

export const DISCUSSION_EXTRA_DEBATER_ROLES: readonly DiscussionExtraDebaterRole[] = [
  'c',
  'd',
  'e',
];

export const DISCUSSION_DEBATER_ROLES: readonly DiscussionDebaterRole[] = ['a', 'b', 'c', 'd', 'e'];

export interface DiscussionModelsMap {
  readonly a: BenchmarkModelSpec;
  readonly moderator: BenchmarkModelSpec;
  readonly b: BenchmarkModelSpec;
  readonly c?: BenchmarkModelSpec | undefined;
  readonly d?: BenchmarkModelSpec | undefined;
  readonly e?: BenchmarkModelSpec | undefined;
}

export interface DiscussionEffectsMap {
  readonly a: string;
  readonly moderator: string;
  readonly b: string;
  readonly c?: string | undefined;
  readonly d?: string | undefined;
  readonly e?: string | undefined;
}

export interface DiscussionSeatProfileIdsMap {
  readonly a: string | null;
  readonly moderator: string | null;
  readonly b: string | null;
  readonly c?: string | null | undefined;
  readonly d?: string | null | undefined;
  readonly e?: string | null | undefined;
}

export interface DiscussionSeatSkillsMap {
  readonly moderator?: readonly string[] | undefined;
  readonly a?: readonly string[] | undefined;
  readonly b?: readonly string[] | undefined;
  readonly c?: readonly string[] | undefined;
  readonly d?: readonly string[] | undefined;
  readonly e?: readonly string[] | undefined;
}

export type DiscussionCoreSeatId = 'moderator' | 'seat-1' | 'seat-2' | 'seat-3' | 'seat-4' | 'seat-5';

export function getActiveExtraDebaterRoles(
  models: DiscussionModelsMap | DiscussionModelsSpec,
): readonly DiscussionExtraDebaterRole[] {
  if (models.c == null) {
    return [];
  }
  if (models.d == null) {
    return ['c'];
  }
  if (models.e == null) {
    return ['c', 'd'];
  }
  return ['c', 'd', 'e'];
}

export function getActiveDebaterRoles(
  models: DiscussionModelsMap | DiscussionModelsSpec,
): readonly DiscussionDebaterRole[] {
  return ['a', 'b', ...getActiveExtraDebaterRoles(models)];
}

export function getActiveParticipantRoles(
  models: DiscussionModelsMap | DiscussionModelsSpec,
): readonly DiscussionHarnessRole[] {
  return ['a', 'moderator', 'b', ...getActiveExtraDebaterRoles(models)];
}

export function getActiveArenaParticipantRoles(
  models: DiscussionModelsMap | DiscussionModelsSpec,
): readonly DiscussionHarnessRole[] {
  return ['moderator', 'a', 'b', ...getActiveExtraDebaterRoles(models)];
}

export function isRoundtableModels(models: DiscussionModelsMap | DiscussionModelsSpec): boolean {
  return models.c != null;
}

export function resolveSeatModelFromMap(
  models: DiscussionModelsMap,
  role: DiscussionHarnessRole,
): BenchmarkModelSpec {
  return models[role] ?? models.a;
}

export function resolveSeatEffectFromMap(
  models: DiscussionModelsMap,
  effects: DiscussionEffectsMap | undefined,
  role: DiscussionHarnessRole,
): string {
  return effects?.[role] ?? resolveSeatModelFromMap(models, role).defaultEffect;
}

export function normalizeActiveEffects(
  models: DiscussionModelsMap,
  effects: DiscussionEffectsMap | undefined,
): DiscussionEffectsMap {
  const out: {
    a: string;
    moderator: string;
    b: string;
    c?: string;
    d?: string;
    e?: string;
  } = {
    a: clampModelEffect(models.a, effects?.a ?? models.a.defaultEffect),
    moderator: clampModelEffect(models.moderator, effects?.moderator ?? models.moderator.defaultEffect),
    b: clampModelEffect(models.b, effects?.b ?? models.b.defaultEffect),
  };
  for (const role of getActiveExtraDebaterRoles(models)) {
    const model = models[role];
    if (model !== undefined) {
      out[role] = clampModelEffect(model, effects?.[role] ?? model.defaultEffect);
    }
  }
  return out;
}

export function formatActiveModelsKey(models: DiscussionModelsMap): string {
  return getActiveParticipantRoles(models)
    .map((role) => resolveSeatModelFromMap(models, role).id)
    .join(':');
}

const ROLE_BY_SEAT_ID: Readonly<Record<string, DiscussionHarnessRole>> = {
  moderator: 'moderator',
  a: 'a',
  'seat-1': 'a',
  b: 'b',
  'seat-2': 'b',
  c: 'c',
  'seat-3': 'c',
  d: 'd',
  'seat-4': 'd',
  e: 'e',
  'seat-5': 'e',
};

const SEAT_ID_BY_ROLE: Readonly<Record<DiscussionHarnessRole, DiscussionCoreSeatId>> = {
  moderator: 'moderator',
  a: 'seat-1',
  b: 'seat-2',
  c: 'seat-3',
  d: 'seat-4',
  e: 'seat-5',
};

export function seatIdToRole(seatId: string | null): DiscussionHarnessRole | null {
  if (seatId === null) {
    return null;
  }
  return Object.hasOwn(ROLE_BY_SEAT_ID, seatId) ? (ROLE_BY_SEAT_ID[seatId] ?? null) : null;
}

export function roleToSeatId(role: DiscussionHarnessRole): DiscussionCoreSeatId {
  return SEAT_ID_BY_ROLE[role];
}

export function debaterRoleToLetter(role: DiscussionDebaterRole): 'A' | 'B' | 'C' | 'D' | 'E' {
  switch (role) {
    case 'a':
      return 'A';
    case 'b':
      return 'B';
    case 'c':
      return 'C';
    case 'd':
      return 'D';
    case 'e':
      return 'E';
  }
}

export interface SeatAccentClasses {
  readonly avatar: string;
  readonly badge: string;
  readonly dot: string;
}

const SEAT_ACCENT_PALETTE: Readonly<Record<DiscussionHarnessRole, SeatAccentClasses>> = {
  a: {
    avatar:
      'border-[var(--debate-sage-border)] bg-[var(--debate-sage-bg)] text-[var(--debate-sage-ink)]',
    badge:
      'border-[var(--debate-sage-border)] bg-[var(--debate-sage-bg)] text-[var(--debate-sage-ink)]',
    dot: 'bg-[var(--debate-sage-accent)]',
  },
  b: {
    avatar:
      'border-[var(--debate-lavender-border)] bg-[var(--debate-lavender-bg)] text-[var(--debate-lavender-ink)]',
    badge:
      'border-[var(--debate-lavender-border)] bg-[var(--debate-lavender-bg)] text-[var(--debate-lavender-ink)]',
    dot: 'bg-[var(--debate-lavender-accent)]',
  },
  c: {
    avatar:
      'border-[var(--debate-sky-border)] bg-[var(--debate-sky-bg)] text-[var(--debate-sky-ink)]',
    badge:
      'border-[var(--debate-sky-border)] bg-[var(--debate-sky-bg)] text-[var(--debate-sky-ink)]',
    dot: 'bg-[var(--debate-sky-accent)]',
  },
  d: {
    avatar:
      'border-[var(--debate-rose-border)] bg-[var(--debate-rose-bg)] text-[var(--debate-rose-ink)]',
    badge:
      'border-[var(--debate-rose-border)] bg-[var(--debate-rose-bg)] text-[var(--debate-rose-ink)]',
    dot: 'bg-[var(--debate-rose-accent)]',
  },
  e: {
    avatar:
      'border-[var(--debate-amber-border)] bg-[var(--debate-amber-bg)] text-[var(--debate-amber-ink)]',
    badge:
      'border-[var(--debate-amber-border)] bg-[var(--debate-amber-bg)] text-[var(--debate-amber-ink)]',
    dot: 'bg-[var(--debate-amber-accent)]',
  },
  moderator: {
    avatar:
      'border-[var(--debate-butter-border)] bg-[var(--debate-butter-bg)] text-[var(--debate-butter-ink)]',
    badge:
      'border-[var(--debate-butter-border)] bg-[var(--debate-butter-bg)] text-[var(--debate-butter-ink)]',
    dot: 'bg-[var(--debate-butter-accent)]',
  },
};

export function getSeatAccentClasses(role: DiscussionHarnessRole): SeatAccentClasses {
  return SEAT_ACCENT_PALETTE[role];
}

export interface RoundtableSeatMutableBundle {
  readonly models: DiscussionModelsMap;
  readonly effects: DiscussionEffectsMap;
  readonly seatProfileIds: DiscussionSeatProfileIdsMap;
  readonly assistants: DiscussionAssistantsMap;
  readonly debaterSkills: Readonly<Record<DiscussionDebaterRole, readonly string[]>>;
}

function pickInitialModelForExtraSeat(
  models: DiscussionModelsMap,
  catalog: ModelCatalogSnapshot,
  availabilityMap: ReadonlyMap<string, ModelAvailability>,
): BenchmarkModelSpec {
  const loaded = requireLoadedModelCatalog(catalog);
  const usedIds = new Set(
    getActiveParticipantRoles(models).map((role) => resolveSeatModelFromMap(models, role).id),
  );
  const replaced = pickReplacementUsableModel(loaded.models, availabilityMap, usedIds);
  if (replaced !== null) {
    return replaced;
  }
  const unused = loaded.models.find((item) => !usedIds.has(item.id));
  return unused ?? loaded.defaultModel;
}

export function addNextExtraSeatBundle(
  current: RoundtableSeatMutableBundle,
  catalog: ModelCatalogSnapshot,
  availabilityMap: ReadonlyMap<string, ModelAvailability>,
): { readonly addedRole: DiscussionExtraDebaterRole; readonly bundle: RoundtableSeatMutableBundle } | null {
  const activeExtras = getActiveExtraDebaterRoles(current.models);
  const nextRole = DISCUSSION_EXTRA_DEBATER_ROLES[activeExtras.length];
  if (nextRole === undefined) {
    return null;
  }
  const pickedModel = pickInitialModelForExtraSeat(current.models, catalog, availabilityMap);
  const defaultAssistant = createDefaultSeatAssistantConfig(availabilityMap, catalog);
  return {
    addedRole: nextRole,
    bundle: {
      models: { ...current.models, [nextRole]: pickedModel },
      effects: { ...current.effects, [nextRole]: pickedModel.defaultEffect },
      seatProfileIds: { ...current.seatProfileIds, [nextRole]: null },
      assistants: { ...current.assistants, [nextRole]: defaultAssistant },
      debaterSkills: { ...current.debaterSkills, [nextRole]: [] },
    },
  };
}

export function removeAndCompactExtraSeatBundle(
  current: RoundtableSeatMutableBundle,
  removedRole: DiscussionExtraDebaterRole,
  catalog: ModelCatalogSnapshot,
): {
  readonly activeExtrasBefore: readonly DiscussionExtraDebaterRole[];
  readonly bundle: RoundtableSeatMutableBundle;
} {
  const activeExtrasBefore = getActiveExtraDebaterRoles(current.models);
  const surviving = activeExtrasBefore.filter((role) => role !== removedRole);
  const fallbackAssistant = createDefaultSeatAssistantConfig(undefined, catalog);

  const nextModels: {
    a: BenchmarkModelSpec;
    moderator: BenchmarkModelSpec;
    b: BenchmarkModelSpec;
    c?: BenchmarkModelSpec;
    d?: BenchmarkModelSpec;
    e?: BenchmarkModelSpec;
  } = { a: current.models.a, moderator: current.models.moderator, b: current.models.b };
  const nextEffects: {
    a: string;
    moderator: string;
    b: string;
    c?: string;
    d?: string;
    e?: string;
  } = { a: current.effects.a, moderator: current.effects.moderator, b: current.effects.b };
  const nextProfiles: {
    a: string | null;
    moderator: string | null;
    b: string | null;
    c?: string | null;
    d?: string | null;
    e?: string | null;
  } = {
    a: current.seatProfileIds.a,
    moderator: current.seatProfileIds.moderator,
    b: current.seatProfileIds.b,
  };
  const nextAssistants: {
    a: DiscussionSeatAssistantConfig;
    b: DiscussionSeatAssistantConfig;
    c?: DiscussionSeatAssistantConfig;
    d?: DiscussionSeatAssistantConfig;
    e?: DiscussionSeatAssistantConfig;
  } = { a: current.assistants.a, b: current.assistants.b };
  const nextSkills: Record<DiscussionDebaterRole, readonly string[]> = {
    a: current.debaterSkills.a,
    b: current.debaterSkills.b,
    c: [],
    d: [],
    e: [],
  };

  surviving.forEach((sourceRole, index) => {
    const destRole = DISCUSSION_EXTRA_DEBATER_ROLES[index];
    const sourceModel = current.models[sourceRole];
    if (destRole === undefined || sourceModel === undefined) {
      return;
    }
    nextModels[destRole] = sourceModel;
    nextEffects[destRole] = current.effects[sourceRole] ?? sourceModel.defaultEffect;
    nextProfiles[destRole] = current.seatProfileIds[sourceRole] ?? null;
    nextAssistants[destRole] = current.assistants[sourceRole] ?? fallbackAssistant;
    nextSkills[destRole] = current.debaterSkills[sourceRole];
  });

  return {
    activeExtrasBefore,
    bundle: {
      models: nextModels,
      effects: nextEffects,
      seatProfileIds: nextProfiles,
      assistants: nextAssistants,
      debaterSkills: nextSkills,
    },
  };
}

export function collectBlockedSeats(
  models: DiscussionModelsMap,
  availabilityMap: ReadonlyMap<string, ModelAvailability>,
  labelForRole: (role: DiscussionHarnessRole) => string,
): readonly {
  readonly label: string;
  readonly model: BenchmarkModelSpec;
  readonly availability: ModelAvailability;
}[] {
  const entries: {
    readonly label: string;
    readonly model: BenchmarkModelSpec;
    readonly availability: ModelAvailability;
  }[] = [];
  for (const role of getActiveParticipantRoles(models)) {
    const model = resolveSeatModelFromMap(models, role);
    const avail = availabilityMap.get(model.id);
    if (avail !== undefined && !avail.usable) {
      entries.push({ label: labelForRole(role), model, availability: avail });
    }
  }
  return entries;
}

export function replaceBlockedSeats(
  models: DiscussionModelsMap,
  effects: DiscussionEffectsMap,
  catalogModels: readonly BenchmarkModelSpec[],
  availabilityMap: ReadonlyMap<string, ModelAvailability>,
): { readonly models: DiscussionModelsMap; readonly effects: DiscussionEffectsMap } {
  const nextModels: {
    a: BenchmarkModelSpec;
    moderator: BenchmarkModelSpec;
    b: BenchmarkModelSpec;
    c?: BenchmarkModelSpec | undefined;
    d?: BenchmarkModelSpec | undefined;
    e?: BenchmarkModelSpec | undefined;
  } = { ...models };
  const nextEffects: {
    a: string;
    moderator: string;
    b: string;
    c?: string | undefined;
    d?: string | undefined;
    e?: string | undefined;
  } = { ...effects };
  const activeRoles = getActiveParticipantRoles(models);
  for (const role of activeRoles) {
    const currentModel = nextModels[role];
    if (currentModel === undefined) {
      continue;
    }
    const avail = availabilityMap.get(currentModel.id);
    if (avail === undefined || avail.usable) {
      continue;
    }
    const excludeIds = new Set<string>();
    for (const other of activeRoles) {
      if (other !== role && other !== 'moderator' && role !== 'moderator') {
        const otherModel = nextModels[other];
        if (otherModel !== undefined) {
          excludeIds.add(otherModel.id);
        }
      }
    }
    const replacement = pickReplacementUsableModel(catalogModels, availabilityMap, excludeIds);
    if (replacement !== null) {
      nextModels[role] = replacement;
      nextEffects[role] = replacement.defaultEffect;
    }
  }
  return { models: nextModels, effects: nextEffects };
}

export function replaceDisabledCliSeats(
  models: DiscussionModelsMap,
  effects: DiscussionEffectsMap,
  catalogModels: readonly BenchmarkModelSpec[],
  availabilityMap: ReadonlyMap<string, ModelAvailability>,
  disabledProviders: ReadonlySet<CliToolKey>,
): { readonly models: DiscussionModelsMap; readonly effects: DiscussionEffectsMap } {
  if (disabledProviders.size === 0) {
    return { models, effects };
  }
  const nextModels: {
    a: BenchmarkModelSpec;
    moderator: BenchmarkModelSpec;
    b: BenchmarkModelSpec;
    c?: BenchmarkModelSpec | undefined;
    d?: BenchmarkModelSpec | undefined;
    e?: BenchmarkModelSpec | undefined;
  } = { ...models };
  const nextEffects: {
    a: string;
    moderator: string;
    b: string;
    c?: string | undefined;
    d?: string | undefined;
    e?: string | undefined;
  } = { ...effects };
  const activeRoles = getActiveParticipantRoles(models);
  for (const role of activeRoles) {
    const currentModel = nextModels[role];
    if (currentModel === undefined || !disabledProviders.has(currentModel.provider)) {
      continue;
    }
    const excludeIds = new Set<string>();
    for (const other of activeRoles) {
      if (other !== role && other !== 'moderator' && role !== 'moderator') {
        const otherModel = nextModels[other];
        if (otherModel !== undefined) {
          excludeIds.add(otherModel.id);
        }
      }
    }
    const replacement = pickReplacementUsableModel(catalogModels, availabilityMap, excludeIds);
    if (replacement !== null) {
      nextModels[role] = replacement;
      nextEffects[role] = replacement.defaultEffect;
    }
  }
  return { models: nextModels, effects: nextEffects };
}

export function resolveInitialDiscussionSeats(
  catalog: ModelCatalogSnapshot,
  availabilityMap: ReadonlyMap<string, ModelAvailability>,
  disabledProviders: ReadonlySet<CliToolKey>,
): { readonly models: DiscussionModelsMap; readonly effects: DiscussionEffectsMap } {
  const loaded = requireLoadedModelCatalog(catalog);
  const defaultModels: DiscussionModelsMap = loaded.discussionSeatDefaults;
  const defaultEffects: DiscussionEffectsMap = {
    a: defaultModels.a.defaultEffect,
    moderator: defaultModels.moderator.defaultEffect,
    b: defaultModels.b.defaultEffect,
  };
  return replaceDisabledCliSeats(
    defaultModels,
    defaultEffects,
    loaded.models,
    availabilityMap,
    disabledProviders,
  );
}

export function buildActiveSeatSkillsMap(
  moderatorSkills: readonly string[],
  debaterSkills: Readonly<Record<DiscussionDebaterRole, readonly string[]>>,
  activeExtras: readonly DiscussionExtraDebaterRole[],
): DiscussionSeatSkillsMap {
  return {
    moderator: moderatorSkills,
    a: debaterSkills.a,
    b: debaterSkills.b,
    ...(activeExtras.includes('c') ? { c: debaterSkills.c } : {}),
    ...(activeExtras.includes('d') ? { d: debaterSkills.d } : {}),
    ...(activeExtras.includes('e') ? { e: debaterSkills.e } : {}),
  };
}

function readActiveExtraPersonaId(
  selectedPersonaIds: DiscussionSeatPersonaIdsMap,
  activeExtras: readonly DiscussionExtraDebaterRole[],
  role: DiscussionExtraDebaterRole,
): string | null {
  return activeExtras.includes(role) ? (selectedPersonaIds[role] ?? null) : null;
}

export function buildRequestedPersonasForActiveSeats(
  selectedPersonaIds: DiscussionSeatPersonaIdsMap,
  selectedTriadPersonaId: string | null,
  activeExtras: readonly DiscussionExtraDebaterRole[],
): DiscussionRequestedPersonas | undefined {
  const result: {
    triadPersonaId?: string | null | undefined;
    a?: string | null | undefined;
    moderator?: string | null | undefined;
    b?: string | null | undefined;
    c?: string | null | undefined;
    d?: string | null | undefined;
    e?: string | null | undefined;
  } = {};
  let hasAny = false;
  if (selectedTriadPersonaId !== null) {
    result.triadPersonaId = selectedTriadPersonaId;
    hasAny = true;
  }
  const seatEntries: readonly (readonly [DiscussionHarnessRole, string | null])[] = [
    ['a', selectedPersonaIds.a],
    ['moderator', selectedPersonaIds.moderator],
    ['b', selectedPersonaIds.b],
    ['c', readActiveExtraPersonaId(selectedPersonaIds, activeExtras, 'c')],
    ['d', readActiveExtraPersonaId(selectedPersonaIds, activeExtras, 'd')],
    ['e', readActiveExtraPersonaId(selectedPersonaIds, activeExtras, 'e')],
  ];
  for (const [role, personaId] of seatEntries) {
    if (personaId !== null) {
      result[role] = personaId;
      hasAny = true;
    }
  }
  return hasAny ? result : undefined;
}

export function pickNextOpenDebaterSeatId(
  activeDebaters: readonly DiscussionDebaterRole[],
  seatPersonaIds: DiscussionSeatPersonaIdsMap,
): DiscussionCoreSeatId | null {
  for (const role of activeDebaters) {
    if ((seatPersonaIds[role] ?? null) === null) {
      return roleToSeatId(role);
    }
  }
  return null;
}

export function resolveRound1ModeOrDefault(
  mode: DiscussionRound1Mode | null | undefined,
): DiscussionRound1Mode {
  return mode === 'sequential' ? 'sequential' : 'parallel';
}

export function mergePackDebaterSkills(
  prev: Readonly<Record<DiscussionDebaterRole, readonly string[]>>,
  applied: {
    readonly seatASkills: readonly string[] | null;
    readonly seatBSkills: readonly string[] | null;
    readonly seatCSkills: readonly string[] | null;
    readonly seatDSkills: readonly string[] | null;
    readonly seatESkills: readonly string[] | null;
  },
): Readonly<Record<DiscussionDebaterRole, readonly string[]>> {
  return {
    a: applied.seatASkills ?? prev.a,
    b: applied.seatBSkills ?? prev.b,
    c: applied.seatCSkills ?? [],
    d: applied.seatDSkills ?? [],
    e: applied.seatESkills ?? [],
  };
}

