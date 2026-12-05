import type { TFunction } from 'i18next';
import type {
  DiscussionPackDefaults,
  DiscussionPersonaItem,
  DiscussionPersonaRoleScope,
  DiscussionTriadPersonaSeats,
} from '../../api/types';
import { i18n } from '../../i18n';
import type { AgentProfileView } from '../types/uiModels';
import {
  personaItemToPackBuilderDraft,
  serializeDiscussionPackToml,
} from './discussionPackSerializer';
import type { enDiscussionSetup } from '../../i18n/resources/en/discussionSetup';

type ExampleKey = `discussionSetup.examples.${keyof typeof enDiscussionSetup.examples}`;
type CategoryKey = `discussionSetup.category.${keyof typeof enDiscussionSetup.category}`;

export interface PersonaTomlExamplePreset {
  readonly id: string;
  readonly labelKey: ExampleKey;
  readonly captionKey: ExampleKey;
  readonly fileName: string;
  readonly toml: string;
}

export const DISCUSSION_PERSONA_CATEGORY_SUGGESTIONS = [
  '소프트웨어·개발',
  '보안·복구',
  '창업·전략',
  '고객·성장',
  '운영·재무',
  '범용·중재',
] as const;

export const MARKET_EXPERIMENT_EXAMPLE_TOML = `schema_version = 1
id = "market-experiment-designer"
display_name = "시장 실험 설계자"
description = "사업 가설을 작은 실험과 판단 기준으로 바꿉니다."
role_scope = "debater"
categories = ["창업·전략"]
instructions = """
주장에 포함된 가설과 아직 확인하지 못한 사실을 구분합니다.
가설마다 대상 고객, 실험 방법, 관측 지표를 제시합니다.
계속·수정·중단 판단의 조건과 남은 불확실성을 밝힙니다.
"""`;

export const EXAMPLE_PERSONA_TOML = `schema_version = 1
id = "performance-profiler"
display_name = "성능·지연시간 프로파일러"
description = "SQLite N+1, 직렬화 오버헤드, 메모리 할당 및 UI 리렌더링 병목을 근거 기반으로 감사"
role_scope = "debater"
categories = ["소프트웨어·개발"]
instructions = """
설계안과 코드를 검토할 때 항상 아래 순서로 성능·지연시간 영향을 검증하세요:
1. I/O 및 SQLite/HTTP 왕복 횟수(N+1 루프 여부)와 배치·캐시 가능성을 확인합니다.
2. 불필요한 메모리 복사, 무제한 버퍼, 비동기 취소 누락 여부를 실제 파일 경로·라인으로 인용합니다.
3. 추측 없이 정량적 개선안과 트레이드오프를 제안합니다.
"""`;

export const EXAMPLE_TRIAD_PERSONA_TOML = `schema_version = 1
id = "custom-triad-pack"
display_name = "맞춤 3인 토론 세트 (A · 중재자 · B)"
description = "참가자 A, 참가자 B, 중재자의 역할 지침 프롬프트를 한 파일에 정의한 3인 세트"
role_scope = "triad"
categories = ["보안·복구"]

[seats]
a = """
당신은 참가자 A(실용주의 아키텍트)다.
기존 모듈 경계를 해치지 않는 가장 단순하고 검증 가능한 구현안을 구체적 파일·심볼 근거와 함께 제안하라.
"""
moderator = """
당신은 중재자(수석 리뷰어)다.
양측 주장의 사실 근거와 미검증 가정을 명확히 분리해 대조하고, 실행 가능한 최종 합의안과 잔여 리스크를 도출하라.
"""
b = """
당신은 참가자 B(보안·안정성 감사관)다.
참가자 A 설계의 장애 전파, 엣지 케이스, 동시성/리소스 한계 및 권한 경계 취약점을 날카롭게 검증하고 대안을 제시하라.
"""`;

export const PERSONA_TOML_EXAMPLES: readonly PersonaTomlExamplePreset[] = [
  {
    id: 'market-experiment-designer',
    labelKey: 'discussionSetup.examples.marketLabel',
    captionKey: 'discussionSetup.examples.marketCaption',
    fileName: 'market-experiment-designer.toml',
    toml: MARKET_EXPERIMENT_EXAMPLE_TOML,
  },
  {
    id: 'performance-profiler',
    labelKey: 'discussionSetup.examples.softwareLabel',
    captionKey: 'discussionSetup.examples.softwareCaption',
    fileName: 'performance-profiler.toml',
    toml: EXAMPLE_PERSONA_TOML,
  },
  {
    id: 'custom-triad-pack',
    labelKey: 'discussionSetup.examples.triadLabel',
    captionKey: 'discussionSetup.examples.triadCaption',
    fileName: 'custom-triad-pack.toml',
    toml: EXAMPLE_TRIAD_PERSONA_TOML,
  },
];

/** Category values stay persona data; only known built-in values get a localized display label. */
const UNCATEGORIZED_PERSONA_CATEGORY = '미분류';
const CATEGORY_LABEL_KEYS: ReadonlyMap<string, CategoryKey> = new Map<string, CategoryKey>([
  ['소프트웨어·개발', 'discussionSetup.category.softwareDev'],
  ['보안·복구', 'discussionSetup.category.securityRecovery'],
  ['창업·전략', 'discussionSetup.category.startupStrategy'],
  ['고객·성장', 'discussionSetup.category.customerGrowth'],
  ['운영·재무', 'discussionSetup.category.opsFinance'],
  ['범용·중재', 'discussionSetup.category.generalModeration'],
  ['창업·비즈니스', 'discussionSetup.category.business'],
  ['소프트웨어·아키텍처', 'discussionSetup.category.software'],
  ['전략·기획', 'discussionSetup.category.strategy'],
  ['연구·분석', 'discussionSetup.category.research'],
  [UNCATEGORIZED_PERSONA_CATEGORY, 'discussionSetup.category.uncategorized'],
]);

export function formatPersonaCategoryLabel(category: string, t: TFunction): string {
  const key = CATEGORY_LABEL_KEYS.get(category);
  return key === undefined ? category : t(key);
}

export function formatPersonaRoleScopeLabel(scope: DiscussionPersonaRoleScope, t: TFunction): string {
  return t(`discussionSetup.roleScope.${scope}`);
}

export function primaryPersonaCategory(persona: DiscussionPersonaItem): string {
  const first = persona.categories?.find((cat) => cat.trim().length > 0)?.trim();
  if (first !== undefined) {
    return first;
  }
  return persona.builtIn ? '소프트웨어·개발' : UNCATEGORIZED_PERSONA_CATEGORY;
}

export function formatPersonaSubtitle(persona: DiscussionPersonaItem, t: TFunction): string {
  const category = formatPersonaCategoryLabel(primaryPersonaCategory(persona), t);
  const roleLabel = formatPersonaRoleScopeLabel(persona.roleScope, t);
  const originLabel = t(persona.builtIn ? 'discussionSetup.personaOrigin.builtIn' : 'discussionSetup.personaOrigin.user');
  return `${category} · ${roleLabel} · ${originLabel}`;
}

function tomlQuoted(raw: string): string {
  return `"${raw.trim().replaceAll('"', '\\"')}"`;
}

function nonBlank(value: string | null | undefined): value is string {
  return value !== undefined && value !== null && value.trim().length > 0;
}

/** `default_profile` wins; otherwise provider/model/effect are emitted only when a model is set. */
function personaDefaultBindingLines(persona: DiscussionPersonaItem): readonly string[] {
  if (nonBlank(persona.defaultProfile)) {
    return [`default_profile = ${tomlQuoted(persona.defaultProfile)}`];
  }
  if (!nonBlank(persona.defaultModel)) {
    return [];
  }
  const lines: string[] = [];
  if (persona.defaultProvider !== undefined && persona.defaultProvider !== null) {
    lines.push(`default_provider = "${persona.defaultProvider}"`);
  }
  lines.push(`default_model = ${tomlQuoted(persona.defaultModel)}`);
  if (nonBlank(persona.defaultEffect)) {
    lines.push(`default_effect = ${tomlQuoted(persona.defaultEffect)}`);
  }
  return lines;
}

const PERSONA_SLUG_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

function hasInlineSeatInstructions(seats: DiscussionTriadPersonaSeats): boolean {
  const activeValues = [seats.a, seats.moderator, seats.b, seats.c, seats.d, seats.e].filter(nonBlank);
  return activeValues.some((value) => !PERSONA_SLUG_PATTERN.test(value.trim()));
}

function formatPackDefaultsTomlBlock(
  defaults: DiscussionPackDefaults | null | undefined,
): string {
  if (defaults == null) {
    return '';
  }
  const lines: string[] = [];
  if (nonBlank(defaults.moderatorPromptId)) {
    lines.push(`moderator_prompt_id = ${tomlQuoted(defaults.moderatorPromptId)}`);
  }
  if (typeof defaults.maxRounds === 'number' && Number.isFinite(defaults.maxRounds)) {
    lines.push(`max_rounds = ${String(Math.trunc(defaults.maxRounds))}`);
  }
  if (typeof defaults.enableWebSearch === 'boolean') {
    lines.push(`enable_web_search = ${defaults.enableWebSearch ? 'true' : 'false'}`);
  }
  if (defaults.round1Mode === 'parallel' || defaults.round1Mode === 'sequential') {
    lines.push(`round1_mode = "${defaults.round1Mode}"`);
  }
  return lines.length > 0 ? `\n\n[pack_defaults]\n${lines.join('\n')}` : '';
}

function formatCategoriesArrayToml(persona: DiscussionPersonaItem): string {
  const rawCats = persona.categories?.map((cat) => cat.trim()).filter((cat) => cat.length > 0) ?? [];
  const list = rawCats.length > 0 ? rawCats : [primaryPersonaCategory(persona)];
  return `[${list.map((cat) => tomlQuoted(cat)).join(', ')}]`;
}

/**
 * Builds an editable TOML draft from an existing persona or pack in either `'edit'` (in-place
 * same ID/name) or `'duplicate'` (`-custom` suffix copy) mode.
 */
export function buildPersonaTomlDraft(
  persona: DiscussionPersonaItem,
  options: {
    readonly mode: 'edit' | 'duplicate';
    readonly catalog?: readonly DiscussionPersonaItem[] | undefined;
    readonly profiles?: readonly AgentProfileView[] | undefined;
  },
): {
  readonly fileName: string;
  readonly toml: string;
} {
  const isEdit = options.mode === 'edit';
  const catalog = options.catalog ?? [];
  const profiles = options.profiles ?? [];
  const nextId = isEdit ? persona.personaId : `${persona.personaId}-custom`.slice(0, 64);
  const nextDisplayName = isEdit
    ? persona.displayName
    : i18n.t('discussionSetup.catalog.derivedName', { name: persona.displayName });
  const escapedName = nextDisplayName.replaceAll('"', '\\"');
  const escapedDesc = persona.description.replaceAll('"', '\\"');
  const categoriesToml = formatCategoriesArrayToml(persona);
  const defaultBindingLines = personaDefaultBindingLines(persona);
  const bindingBlock = defaultBindingLines.length > 0 ? `\n${defaultBindingLines.join('\n')}` : '';

  if (persona.seats !== null) {
    const hasSeatConfigs = (persona.seatConfigs?.length ?? 0) > 0;
    const usePackBuilder =
      hasSeatConfigs || (persona.packDefaults != null && !hasInlineSeatInstructions(persona.seats));
    if (usePackBuilder) {
      const clonedDraft = personaItemToPackBuilderDraft(persona, {
        cloneAsNew: !isEdit,
        catalog: catalog.some((item) => item.personaId === persona.personaId)
          ? catalog
          : [persona, ...catalog],
        profiles,
      });
      return {
        fileName: `${nextId}.toml`,
        toml: serializeDiscussionPackToml({
          ...clonedDraft,
          id: nextId,
          displayName: nextDisplayName,
        }),
      };
    }
    const extraSeatLines = [
      ...(nonBlank(persona.seats.c) ? [`\nc = """\n${persona.seats.c}\n"""`] : []),
      ...(nonBlank(persona.seats.d) ? [`\nd = """\n${persona.seats.d}\n"""`] : []),
      ...(nonBlank(persona.seats.e) ? [`\ne = """\n${persona.seats.e}\n"""`] : []),
    ].join('');
    const extraLines =
      persona.seats.extraDebaters !== undefined && persona.seats.extraDebaters.length > 0
        ? `\nextra_debaters = [${persona.seats.extraDebaters.map((id) => `"${id.replaceAll('"', '\\"')}"`).join(', ')}]`
        : '';
    const packDefaultsBlock = formatPackDefaultsTomlBlock(persona.packDefaults);
    return {
      fileName: `${nextId}.toml`,
      toml: `schema_version = 1\nid = "${nextId}"\ndisplay_name = "${escapedName}"\ndescription = "${escapedDesc}"\nrole_scope = "${persona.roleScope}"\ncategories = ${categoriesToml}${bindingBlock}\n\n[seats]\na = """\n${persona.seats.a}\n"""\nmoderator = """\n${persona.seats.moderator}\n"""\nb = """\n${persona.seats.b}\n"""${extraSeatLines}${extraLines}${packDefaultsBlock}`,
    };
  }
  return {
    fileName: `${nextId}.toml`,
    toml: `schema_version = 1\nid = "${nextId}"\ndisplay_name = "${escapedName}"\ndescription = "${escapedDesc}"\nrole_scope = "${persona.roleScope}"\ncategories = ${categoriesToml}${bindingBlock}\ninstructions = """\n${persona.instructions}\n"""`,
  };
}

/**
 * Builds an editable TOML copy of a persona or pack. Pass the live catalog and profiles so pack
 * seats keep their persona defaults and profile bindings instead of falling back to placeholders.
 */
export function buildDerivedPersonaToml(
  persona: DiscussionPersonaItem,
  context: {
    readonly catalog: readonly DiscussionPersonaItem[];
    readonly profiles: readonly AgentProfileView[];
  } = { catalog: [], profiles: [] },
): {
  readonly fileName: string;
  readonly toml: string;
} {
  return buildPersonaTomlDraft(persona, {
    mode: 'duplicate',
    catalog: context.catalog,
    profiles: context.profiles,
  });
}

export function extractPersonaCategories(
  personas: readonly DiscussionPersonaItem[],
): readonly string[] {
  const seen = new Set<string>();
  for (const persona of personas) {
    const cats =
      persona.categories !== undefined && persona.categories.length > 0
        ? persona.categories
        : [primaryPersonaCategory(persona)];
    for (const cat of cats) {
      const trimmed = cat.trim();
      if (trimmed.length > 0) {
        seen.add(trimmed);
      }
    }
  }
  return Array.from(seen);
}

export function matchesPersonaCategory(
  persona: DiscussionPersonaItem,
  selectedCategory: string,
): boolean {
  if (selectedCategory === 'all') {
    return true;
  }
  const cats =
    persona.categories !== undefined && persona.categories.length > 0
      ? persona.categories
      : [primaryPersonaCategory(persona)];
  return cats.includes(selectedCategory);
}

export function filterPersonasByCategory(
  personas: readonly DiscussionPersonaItem[],
  selectedCategory: string,
): readonly DiscussionPersonaItem[] {
  return personas.filter((item) => matchesPersonaCategory(item, selectedCategory));
}

/** A pack (triad/pack scope, or any entry that carries a `[seats]` table) rather than a single persona. */
export function isPackPersona(item: DiscussionPersonaItem): boolean {
  return item.roleScope === 'triad' || item.roleScope === 'pack' || item.seats !== null;
}
