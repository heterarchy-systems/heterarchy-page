import type {
  DiscussionDebaterRole,
  DiscussionExtraDebaterRole,
  DiscussionPackSeatConfig,
  DiscussionPackSeatKey,
  DiscussionPersonaItem,
  DiscussionRound1Mode,
} from '../../api/types';
import {
  findBenchmarkModelByIdOrName,
  getModelCatalogSnapshot,
  isAllowedDiscussionAssistantModel,
  type BenchmarkModelSpec,
} from '../../config/modelCatalog';
import { i18n } from '../../i18n';
import type { AgentProfileView } from '../types/uiModels';
import {
  createDefaultSeatAssistantConfig,
  type DiscussionAssistantCount,
  type DiscussionAssistantsMap,
} from './discussionAssistantConfig';
import {
  DISCUSSION_DEBATER_ROLES,
  getActiveDebaterRoles,
  resolveSeatModelFromMap,
  type DiscussionEffectsMap,
  type DiscussionModelsMap,
  type DiscussionSeatProfileIdsMap,
} from './discussionRoundtableSeats';
import {
  findMatchingProfile,
  resolvePersonaDefaultBinding,
  resolveProfileModelBinding,
} from './discussionSeatProfileBinding';
import { clampModelEffect } from './orchestrationPromptBuilders';

/** Default category for new/derived discussion packs (one of the six canonical categories). */
export const DEFAULT_DISCUSSION_PACK_CATEGORY = '창업·전략';

export type DiscussionPackBuilderMode = 'create' | 'edit' | 'clone';

export interface DiscussionPackBuilderSeatDraft {
  readonly key: string;
  readonly personaId: string;
  readonly profileId: string | null;
  readonly model: BenchmarkModelSpec;
  readonly effect: string;
  readonly attachedSkills: readonly string[];
  readonly assistantCount: DiscussionAssistantCount;
  readonly assistantModel: BenchmarkModelSpec;
  readonly assistantEffect: string;
  readonly assistantSkills: readonly string[];
}

export const MAX_PACK_BUILDER_DEBATERS = 5;

export interface DiscussionPackBuilderDraft {
  readonly mode: DiscussionPackBuilderMode;
  readonly id: string;
  readonly displayName: string;
  readonly description: string;
  readonly category: string;
  readonly instructions: string;
  readonly moderatorPromptId: string;
  readonly maxRounds: number;
  readonly enableWebSearch: boolean;
  readonly round1Mode: DiscussionRound1Mode;
  readonly moderator: DiscussionPackBuilderSeatDraft;
  readonly debaters: readonly DiscussionPackBuilderSeatDraft[];
}

const PACK_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const DEFAULT_PACK_INSTRUCTIONS =
  '각 좌석의 전문 관점을 함께 적용한다. 강제 찬반이나 합의를 요구하지 않으며 기존 하네스의 진행 규칙과 권한을 유지한다.';

function escapeTomlString(raw: string): string {
  return raw.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\n', ' ').trim();
}

function formatTomlStringArray(values: readonly string[]): string {
  return `[${values.map((v) => `"${escapeTomlString(v)}"`).join(', ')}]`;
}

function clampAssistantCount(raw: number | null | undefined): DiscussionAssistantCount {
  if (raw === 1 || raw === 2 || raw === 3) {
    return raw;
  }
  return 0;
}

function resolveAssistantModelSpec(
  rawModelId: string | null | undefined,
  rawProvider: 'codex' | 'agy' | 'claude' | null | undefined,
): BenchmarkModelSpec {
  const catalog = getModelCatalogSnapshot();
  const trimmed = rawModelId?.trim() ?? '';
  if (trimmed.length === 0) {
    return catalog.defaultDiscussionAssistantModel;
  }
  const found = findBenchmarkModelByIdOrName(trimmed, rawProvider ?? undefined, catalog);
  if (found !== undefined && isAllowedDiscussionAssistantModel(found.id, undefined, catalog)) {
    return found;
  }
  return catalog.defaultDiscussionAssistantModel;
}

function pickDistinctModel(index: number): BenchmarkModelSpec {
  const catalog = getModelCatalogSnapshot();
  const pool = catalog.models.length > 0 ? catalog.models : [catalog.defaultModel];
  return pool[index % pool.length] ?? catalog.defaultModel;
}

function resolveSeatModelBinding(input: {
  readonly cfg: DiscussionPackSeatConfig | undefined;
  readonly persona: DiscussionPersonaItem | undefined;
  readonly profiles: readonly AgentProfileView[];
  readonly fallbackModel: BenchmarkModelSpec;
}): {
  readonly profileId: string | null;
  readonly model: BenchmarkModelSpec;
  readonly effect: string;
} {
  const { cfg, persona, profiles, fallbackModel } = input;
  const rawProfileId = cfg?.profileId?.trim() ?? '';
  if (rawProfileId.length > 0) {
    const matched = findMatchingProfile(profiles, rawProfileId);
    const resolved = matched !== undefined ? resolveProfileModelBinding(matched) : null;
    if (matched !== undefined && resolved !== null) {
      return { profileId: matched.profileId, model: resolved.model, effect: resolved.effect };
    }
  }
  const rawModelId = cfg?.modelId?.trim() ?? '';
  if (rawModelId.length > 0) {
    const found = findBenchmarkModelByIdOrName(rawModelId, cfg?.provider ?? undefined);
    if (found !== undefined) {
      return {
        profileId: null,
        model: found,
        effect: clampModelEffect(found, cfg?.effect ?? found.defaultEffect),
      };
    }
  }
  if (rawProfileId.length === 0 && rawModelId.length === 0) {
    const defaultBinding = resolvePersonaDefaultBinding(persona, profiles);
    if (defaultBinding !== null) {
      return defaultBinding;
    }
  }
  return { profileId: null, model: fallbackModel, effect: fallbackModel.defaultEffect };
}

function buildSeatDraftFromConfig(input: {
  readonly key: string;
  readonly personaId: string;
  readonly config: DiscussionPackSeatConfig | undefined;
  readonly catalog: readonly DiscussionPersonaItem[];
  readonly profiles: readonly AgentProfileView[];
  readonly fallbackModelIndex: number;
  readonly isModerator: boolean;
}): DiscussionPackBuilderSeatDraft {
  const fallbackModel = pickDistinctModel(input.fallbackModelIndex);
  const persona = input.catalog.find((item) => item.personaId === input.personaId);
  const cfg = input.config;
  const binding = resolveSeatModelBinding({
    cfg,
    persona,
    profiles: input.profiles,
    fallbackModel,
  });

  const assistantCount = input.isModerator ? 0 : clampAssistantCount(cfg?.assistantCount);
  const assistantModel = resolveAssistantModelSpec(cfg?.assistantModelId, cfg?.assistantProvider);
  const assistantEffect = clampModelEffect(
    assistantModel,
    cfg?.assistantEffect ?? assistantModel.defaultEffect,
  );

  return {
    key: input.key,
    personaId: input.personaId,
    profileId: binding.profileId,
    model: binding.model,
    effect: binding.effect,
    attachedSkills: cfg?.attachedSkills ?? [],
    assistantCount,
    assistantModel,
    assistantEffect,
    assistantSkills: input.isModerator ? [] : (cfg?.assistantSkills ?? []),
  };
}

/** Derives a unique valid TOML slug ID (`a-z0-9_-`, max 64 chars) for a new or cloned pack. */
export function derivePackSlugId(
  displayName: string,
  existingIds: ReadonlySet<string>,
  basePrefix = 'pack-custom',
): string {
  const ascii = displayName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44);
  const root = ascii.length >= 2 ? `pack-${ascii}` : basePrefix;
  const candidate = root.slice(0, 56);
  if (!existingIds.has(candidate)) {
    return candidate;
  }
  for (let n = 2; n <= 99; n += 1) {
    const numbered = `${candidate.slice(0, 52)}-${String(n)}`;
    if (!existingIds.has(numbered)) {
      return numbered;
    }
  }
  return `${candidate.slice(0, 46)}-${String(Date.now() % 100_000)}`;
}

/** Creates a fresh visual Pack Builder draft seeded with sensible catalog personas & defaults. */
export function createEmptyPackBuilderDraft(input: {
  readonly catalog: readonly DiscussionPersonaItem[];
  readonly profiles: readonly AgentProfileView[];
  readonly existingIds: ReadonlySet<string>;
}): DiscussionPackBuilderDraft {
  const modPersonas = input.catalog.filter(isPackModeratorCandidate);
  const debaterPersonas = input.catalog.filter(isPackDebaterCandidate);
  const modId = modPersonas[0]?.personaId ?? '';
  const seat1Id = debaterPersonas[0]?.personaId ?? '';
  const seat2Id = debaterPersonas[1]?.personaId ?? '';

  return {
    mode: 'create',
    id: derivePackSlugId('', input.existingIds, 'pack-custom-v1'),
    displayName: '',
    description: '',
    category: DEFAULT_DISCUSSION_PACK_CATEGORY,
    instructions: DEFAULT_PACK_INSTRUCTIONS,
    moderatorPromptId: 'inquiry',
    maxRounds: 4,
    enableWebSearch: true,
    round1Mode: 'parallel',
    moderator: buildSeatDraftFromConfig({
      key: 'moderator',
      personaId: modId,
      config: undefined,
      catalog: input.catalog,
      profiles: input.profiles,
      fallbackModelIndex: 0,
      isModerator: true,
    }),
    debaters: [
      buildSeatDraftFromConfig({
        key: 'debater-1',
        personaId: seat1Id,
        config: undefined,
        catalog: input.catalog,
        profiles: input.profiles,
        fallbackModelIndex: 1,
        isModerator: false,
      }),
      buildSeatDraftFromConfig({
        key: 'debater-2',
        personaId: seat2Id,
        config: undefined,
        catalog: input.catalog,
        profiles: input.profiles,
        fallbackModelIndex: 2,
        isModerator: false,
      }),
    ],
  };
}

function buildSeatConfigIndex(
  seatConfigs: readonly DiscussionPackSeatConfig[] | undefined,
): ReadonlyMap<DiscussionPackSeatKey, DiscussionPackSeatConfig> {
  const index = new Map<DiscussionPackSeatKey, DiscussionPackSeatConfig>();
  if (seatConfigs === undefined) {
    return index;
  }
  for (const cfg of seatConfigs) {
    index.set(cfg.seat, cfg);
  }
  return index;
}

/** Single personas that may take a pack's moderator seat. */
export function isPackModeratorCandidate(item: DiscussionPersonaItem): boolean {
  return item.seats === null && (item.roleScope === 'moderator' || item.roleScope === 'any');
}

/** Single personas that may take a pack's debater seat. */
export function isPackDebaterCandidate(item: DiscussionPersonaItem): boolean {
  return (
    item.seats === null &&
    (item.roleScope === 'debater' ||
      item.roleScope === 'any' ||
      item.roleScope === 'a' ||
      item.roleScope === 'b' ||
      item.roleScope === 'c' ||
      item.roleScope === 'd' ||
      item.roleScope === 'e')
  );
}

/** Debater persona ids of a 3-to-6 seat pack in canonical seat order (A, B[, C[, D[, E]]]). */
export function packDebaterPersonaIds(pack: DiscussionPersonaItem): readonly string[] {
  const seats = pack.seats;
  const ids: string[] = [seats?.a ?? '', seats?.b ?? ''];
  const c = seats?.c?.trim() ?? '';
  if (c.length > 0) {
    ids.push(c);
    const d = seats?.d?.trim() ?? '';
    if (d.length > 0) {
      ids.push(d);
      const e = seats?.e?.trim() ?? '';
      if (e.length > 0) {
        ids.push(e);
      }
    }
  }
  return ids;
}

/** Creates a fresh visual debater seat draft when appending a C/D/E seat in the Pack Builder. */
export function createPackBuilderExtraDebaterDraft(input: {
  readonly index: number;
  readonly usedPersonaIds: ReadonlySet<string>;
  readonly catalog: readonly DiscussionPersonaItem[];
  readonly profiles: readonly AgentProfileView[];
}): DiscussionPackBuilderSeatDraft {
  const candidates = input.catalog.filter(isPackDebaterCandidate);
  const unused = candidates.find((item) => !input.usedPersonaIds.has(item.personaId));
  return buildSeatDraftFromConfig({
    key: `debater-${String(input.index + 1)}-${String(Date.now())}`,
    personaId: unused?.personaId ?? '',
    config: undefined,
    catalog: input.catalog,
    profiles: input.profiles,
    fallbackModelIndex: input.index + 1,
    isModerator: false,
  });
}

function buildPackDebaterDrafts(input: {
  readonly pack: DiscussionPersonaItem;
  readonly seatConfigByKey: ReadonlyMap<DiscussionPackSeatKey, DiscussionPackSeatConfig>;
  readonly catalog: readonly DiscussionPersonaItem[];
  readonly profiles: readonly AgentProfileView[];
}): readonly DiscussionPackBuilderSeatDraft[] {
  return packDebaterPersonaIds(input.pack).map((personaId, index) => {
    const seatKey: DiscussionDebaterRole = DISCUSSION_DEBATER_ROLES[index] ?? 'b';
    return buildSeatDraftFromConfig({
      key: `debater-${String(index + 1)}`,
      personaId,
      config: input.seatConfigByKey.get(seatKey),
      catalog: input.catalog,
      profiles: input.profiles,
      fallbackModelIndex: index + 1,
      isModerator: false,
    });
  });
}

function resolvePackMetadataDefaults(pack: DiscussionPersonaItem): {
  readonly category: string;
  readonly instructions: string;
  readonly moderatorPromptId: string;
  readonly maxRounds: number;
  readonly enableWebSearch: boolean;
  readonly round1Mode: DiscussionRound1Mode;
} {
  const firstCategory = pack.categories?.[0]?.trim() ?? '';
  const trimmedPromptId = pack.packDefaults?.moderatorPromptId?.trim() ?? '';
  return {
    category: firstCategory.length > 0 ? firstCategory : DEFAULT_DISCUSSION_PACK_CATEGORY,
    instructions: pack.instructions.trim().length > 0 ? pack.instructions : DEFAULT_PACK_INSTRUCTIONS,
    moderatorPromptId: trimmedPromptId.length > 0 ? trimmedPromptId : 'inquiry',
    maxRounds: pack.packDefaults?.maxRounds ?? 4,
    enableWebSearch: pack.packDefaults?.enableWebSearch ?? true,
    round1Mode: pack.packDefaults?.round1Mode === 'sequential' ? 'sequential' : 'parallel',
  };
}

/** Converts an existing pack (legacy `[seats]`-only or full-preset) into an editable visual draft. */
export function personaItemToPackBuilderDraft(
  pack: DiscussionPersonaItem,
  options: {
    readonly cloneAsNew?: boolean | undefined;
    readonly catalog: readonly DiscussionPersonaItem[];
    readonly profiles: readonly AgentProfileView[];
    readonly existingIds?: ReadonlySet<string> | undefined;
  },
): DiscussionPackBuilderDraft {
  const shouldClone = options.cloneAsNew === true || pack.builtIn;
  const existingIds =
    options.existingIds ?? new Set(options.catalog.map((item) => item.personaId));
  const seatConfigByKey = buildSeatConfigIndex(pack.seatConfigs);
  const debaters = buildPackDebaterDrafts({
    pack,
    seatConfigByKey,
    catalog: options.catalog,
    profiles: options.profiles,
  });
  const nextId = shouldClone
    ? derivePackSlugId('', existingIds, `${pack.personaId}-copy`.slice(0, 56))
    : pack.personaId;
  const meta = resolvePackMetadataDefaults(pack);

  return {
    mode: shouldClone ? 'clone' : 'edit',
    id: nextId,
    displayName: shouldClone
      ? i18n.t('discussionSetup.packBuilder.copyName', { name: pack.displayName })
      : pack.displayName,
    description: pack.description,
    category: meta.category,
    instructions: meta.instructions,
    moderatorPromptId: meta.moderatorPromptId,
    maxRounds: meta.maxRounds,
    enableWebSearch: meta.enableWebSearch,
    round1Mode: meta.round1Mode,
    moderator: buildSeatDraftFromConfig({
      key: 'moderator',
      personaId: pack.seats?.moderator ?? '',
      config: seatConfigByKey.get('moderator'),
      catalog: options.catalog,
      profiles: options.profiles,
      fallbackModelIndex: 0,
      isModerator: true,
    }),
    debaters,
  };
}

/** Captures the live `새 토론 구성` 3-to-6 seat setup into a visual Pack Builder draft for 1-click save. */
export function currentSetupToPackBuilderDraft(input: {
  readonly moderatorPersonaId: string | null;
  readonly seatAPersonaId: string | null;
  readonly seatBPersonaId: string | null;
  readonly seatCPersonaId?: string | null | undefined;
  readonly seatDPersonaId?: string | null | undefined;
  readonly seatEPersonaId?: string | null | undefined;
  readonly models: DiscussionModelsMap;
  readonly effects: DiscussionEffectsMap;
  readonly seatProfileIds?: DiscussionSeatProfileIdsMap | undefined;
  readonly assistants: DiscussionAssistantsMap;
  readonly moderatorSkillIds: readonly string[];
  readonly seatASkills: readonly string[];
  readonly seatBSkills: readonly string[];
  readonly seatCSkills?: readonly string[] | undefined;
  readonly seatDSkills?: readonly string[] | undefined;
  readonly seatESkills?: readonly string[] | undefined;
  readonly selectedModeratorPromptId: string;
  readonly effectiveMaxRounds: number;
  readonly enableWebSearch: boolean;
  readonly round1Mode?: DiscussionRound1Mode | undefined;
  readonly existingIds: ReadonlySet<string>;
}): DiscussionPackBuilderDraft {
  const clampRounds = Math.max(2, Math.min(6, Math.trunc(input.effectiveMaxRounds)));
  const fallbackAssistant = createDefaultSeatAssistantConfig();
  const personaByRole: Readonly<Record<DiscussionDebaterRole, string | null>> = {
    a: input.seatAPersonaId,
    b: input.seatBPersonaId,
    c: input.seatCPersonaId ?? null,
    d: input.seatDPersonaId ?? null,
    e: input.seatEPersonaId ?? null,
  };
  const skillsByRole: Readonly<Record<DiscussionDebaterRole, readonly string[]>> = {
    a: input.seatASkills,
    b: input.seatBSkills,
    c: input.seatCSkills ?? [],
    d: input.seatDSkills ?? [],
    e: input.seatESkills ?? [],
  };
  const debaters: DiscussionPackBuilderSeatDraft[] = getActiveDebaterRoles(input.models).map(
    (role, index) => {
      const model = resolveSeatModelFromMap(input.models, role);
      const asst = input.assistants[role] ?? fallbackAssistant;
      return {
        key: `debater-${String(index + 1)}`,
        personaId: personaByRole[role] ?? '',
        profileId: input.seatProfileIds?.[role] ?? null,
        model,
        effect: input.effects[role] ?? model.defaultEffect,
        attachedSkills: skillsByRole[role],
        assistantCount: asst.count,
        assistantModel: asst.model,
        assistantEffect: asst.effect,
        assistantSkills: asst.attachedSkills ?? [],
      };
    },
  );

  return {
    mode: 'create',
    id: derivePackSlugId('', input.existingIds, 'pack-setup-v1'),
    displayName: '',
    description: '',
    category: DEFAULT_DISCUSSION_PACK_CATEGORY,
    instructions: DEFAULT_PACK_INSTRUCTIONS,
    moderatorPromptId: input.selectedModeratorPromptId || 'inquiry',
    maxRounds: clampRounds,
    enableWebSearch: input.enableWebSearch,
    round1Mode: input.round1Mode === 'sequential' ? 'sequential' : 'parallel',
    moderator: {
      key: 'moderator',
      personaId: input.moderatorPersonaId ?? '',
      profileId: input.seatProfileIds?.moderator ?? null,
      model: input.models.moderator,
      effect: input.effects.moderator,
      attachedSkills: input.moderatorSkillIds,
      assistantCount: 0,
      assistantModel: getModelCatalogSnapshot().defaultDiscussionAssistantModel,
      assistantEffect: getModelCatalogSnapshot().defaultDiscussionAssistantModel.defaultEffect,
      assistantSkills: [],
    },
    debaters,
  };
}

/** Validates a visual Pack Builder draft before serializing and saving to Orchestration. */
/** Typed validation failure; the caller translates it so the message follows the active locale. */
export interface PackValidationError {
  readonly key:
    | 'discussionSetup.packErrors.invalidId'
    | 'discussionSetup.packErrors.duplicateId'
    | 'discussionSetup.packErrors.nameRequired'
    | 'discussionSetup.packErrors.moderatorRequired'
    | 'discussionSetup.packErrors.debaterCount'
    | 'discussionSetup.packErrors.debaterPersonaRequired'
    | 'discussionSetup.packErrors.duplicatePersona';
  readonly params: Readonly<Record<string, string | number>>;
}

export function validatePackBuilderDraft(
  draft: DiscussionPackBuilderDraft,
  existingIds: ReadonlySet<string>,
): { readonly ok: true } | { readonly ok: false; readonly error: PackValidationError } {
  const id = draft.id.trim();
  if (!PACK_ID_PATTERN.test(id)) {
    return {
      ok: false,
      error: { key: 'discussionSetup.packErrors.invalidId', params: {} },
    };
  }
  if (draft.mode !== 'edit' && existingIds.has(id)) {
    return {
      ok: false,
      error: { key: 'discussionSetup.packErrors.duplicateId', params: { id } },
    };
  }
  if (draft.displayName.trim().length === 0) {
    return { ok: false, error: { key: 'discussionSetup.packErrors.nameRequired', params: {} } };
  }
  if (draft.moderator.personaId.trim().length === 0) {
    return { ok: false, error: { key: 'discussionSetup.packErrors.moderatorRequired', params: {} } };
  }
  if (draft.debaters.length < 2 || draft.debaters.length > MAX_PACK_BUILDER_DEBATERS) {
    return {
      ok: false,
      error: {
        key: 'discussionSetup.packErrors.debaterCount',
        params: { min: 2, max: MAX_PACK_BUILDER_DEBATERS },
      },
    };
  }
  const seenDebaters = new Set<string>();
  for (let i = 0; i < draft.debaters.length; i += 1) {
    const personaId = draft.debaters[i]?.personaId.trim() ?? '';
    if (personaId.length === 0) {
      return {
        ok: false,
        error: { key: 'discussionSetup.packErrors.debaterPersonaRequired', params: { n: i + 1 } },
      };
    }
    if (seenDebaters.has(personaId)) {
      return {
        ok: false,
        error: { key: 'discussionSetup.packErrors.duplicatePersona', params: { id: personaId } },
      };
    }
    seenDebaters.add(personaId);
  }
  return { ok: true };
}

function serializeSeatConfigBlock(
  seatKey: DiscussionPackSeatKey,
  seat: DiscussionPackBuilderSeatDraft,
  isModerator: boolean,
): string {
  const trimmedPersonaId = seat.personaId.trim();
  const lines: string[] = [
    '[[seat_configs]]',
    `seat = "${seatKey}"`,
    ...(PACK_ID_PATTERN.test(trimmedPersonaId)
      ? [`persona_id = "${escapeTomlString(trimmedPersonaId)}"`]
      : []),
  ];
  if (seat.profileId !== null && seat.profileId.trim().length > 0) {
    lines.push(`profile_id = "${escapeTomlString(seat.profileId)}"`);
  } else {
    lines.push(`provider = "${seat.model.provider}"`);
    lines.push(`model_id = "${escapeTomlString(seat.model.id)}"`);
    lines.push(`effect = "${escapeTomlString(seat.effect)}"`);
  }
  const skills = seat.attachedSkills.map((s) => s.trim()).filter((s) => s.length > 0);
  if (skills.length > 0) {
    lines.push(`attached_skills = ${formatTomlStringArray(skills)}`);
  }
  if (!isModerator) {
    lines.push(`assistant_count = ${String(seat.assistantCount)}`);
    if (seat.assistantCount > 0) {
      const catalog = getModelCatalogSnapshot();
      const safeAssistantModel = isAllowedDiscussionAssistantModel(
        seat.assistantModel.id,
        undefined,
        catalog,
      )
        ? seat.assistantModel
        : catalog.defaultDiscussionAssistantModel;
      const safeAssistantEffect = clampModelEffect(safeAssistantModel, seat.assistantEffect);
      lines.push(`assistant_provider = "${safeAssistantModel.provider}"`);
      lines.push(`assistant_model_id = "${escapeTomlString(safeAssistantModel.id)}"`);
      lines.push(`assistant_effect = "${escapeTomlString(safeAssistantEffect)}"`);
      const assistantSkills = seat.assistantSkills.map((s) => s.trim()).filter((s) => s.length > 0);
      if (assistantSkills.length > 0) {
        lines.push(`assistant_skills = ${formatTomlStringArray(assistantSkills)}`);
      }
    }
  }
  return lines.join('\n');
}

/**
 * Serializes a visual Pack Builder draft into canonical Orchestration TOML with
 * `[seats]`, `[pack_defaults]`, and `[[seat_configs]]`.
 */
export function serializeDiscussionPackToml(draft: DiscussionPackBuilderDraft): string {
  const id = escapeTomlString(draft.id);
  const displayName = escapeTomlString(draft.displayName);
  const description = escapeTomlString(
    draft.description.trim().length > 0
      ? draft.description
      : i18n.t('discussionSetup.packBuilder.defaultDescription', {
          name: draft.displayName.trim() || i18n.t('discussionSetup.packBuilder.defaultName'),
        }),
  );
  const category = escapeTomlString(draft.category.trim() || DEFAULT_DISCUSSION_PACK_CATEGORY);
  const instructions = (
    draft.instructions.trim().length > 0 ? draft.instructions : DEFAULT_PACK_INSTRUCTIONS
  ).replaceAll("'''", '"""');

  const seatA = draft.debaters[0];
  const seatB = draft.debaters[1];
  const extraDebaters: readonly (readonly [DiscussionExtraDebaterRole, DiscussionPackBuilderSeatDraft | undefined])[] =
    [
      ['c', draft.debaters[2]],
      ['d', draft.debaters[3]],
      ['e', draft.debaters[4]],
    ];
  const rounds = Math.max(2, Math.min(6, Math.trunc(draft.maxRounds)));
  const isRoundtable = draft.debaters.length >= 3;

  const headerLines = [
    'schema_version = 1',
    `id = "${id}"`,
    `display_name = "${displayName}"`,
    `description = "${description}"`,
    'role_scope = "pack"',
    `categories = ["${category}"]`,
    `instructions = '''\n${instructions}\n'''`,
  ];

  const seatsLines = [
    '[seats]',
    `a = "${escapeTomlString(seatA?.personaId ?? '')}"`,
    `moderator = "${escapeTomlString(draft.moderator.personaId)}"`,
    `b = "${escapeTomlString(seatB?.personaId ?? '')}"`,
  ];
  for (const [role, seat] of extraDebaters) {
    if (seat !== undefined) {
      seatsLines.push(`${role} = "${escapeTomlString(seat.personaId)}"`);
    }
  }

  const defaultsLines = [
    '[pack_defaults]',
    `moderator_prompt_id = "${escapeTomlString(draft.moderatorPromptId || 'inquiry')}"`,
    `max_rounds = ${String(rounds)}`,
    `enable_web_search = ${draft.enableWebSearch ? 'true' : 'false'}`,
    ...(isRoundtable ? [`round1_mode = "${draft.round1Mode}"`] : []),
  ];

  const seatConfigBlocks: string[] = [
    serializeSeatConfigBlock('moderator', draft.moderator, true),
  ];
  if (seatA !== undefined) {
    seatConfigBlocks.push(serializeSeatConfigBlock('a', seatA, false));
  }
  if (seatB !== undefined) {
    seatConfigBlocks.push(serializeSeatConfigBlock('b', seatB, false));
  }
  for (const [role, seat] of extraDebaters) {
    if (seat !== undefined) {
      seatConfigBlocks.push(serializeSeatConfigBlock(role, seat, false));
    }
  }

  return [
    headerLines.join('\n'),
    seatsLines.join('\n'),
    defaultsLines.join('\n'),
    ...seatConfigBlocks,
  ].join('\n\n');
}

export const serializePackBuilderDraftToToml = serializeDiscussionPackToml;
