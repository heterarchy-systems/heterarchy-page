import type { DiscussionPersonaItem, DiscussionPersonaRoleScope } from '../../api/types';

export interface PersonaTomlExamplePreset {
  readonly id: string;
  readonly label: string;
  readonly caption: string;
  readonly fileName: string;
  readonly toml: string;
}

export const MARKET_EXPERIMENT_EXAMPLE_TOML = `schema_version = 1
id = "market-experiment-designer"
display_name = "시장 실험 설계자"
description = "사업 가설을 작은 실험과 판단 기준으로 바꿉니다."
role_scope = "debater"
categories = ["창업·비즈니스"]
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
categories = ["소프트웨어·아키텍처"]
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
categories = ["소프트웨어·아키텍처"]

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
    label: '창업·비즈니스 예제',
    caption: '단일 페르소나 등록 예제 (창업·비즈니스)',
    fileName: 'market-experiment-designer.toml',
    toml: MARKET_EXPERIMENT_EXAMPLE_TOML,
  },
  {
    id: 'performance-profiler',
    label: '소프트웨어 예제',
    caption: '단일 페르소나 등록 예제 (소프트웨어·아키텍처)',
    fileName: 'performance-profiler.toml',
    toml: EXAMPLE_PERSONA_TOML,
  },
  {
    id: 'custom-triad-pack',
    label: '3인 세트 예제',
    caption: '3인 세트(A·중재자·B) 등록 예제',
    fileName: 'custom-triad-pack.toml',
    toml: EXAMPLE_TRIAD_PERSONA_TOML,
  },
];

const ROLE_SCOPE_LABELS: Readonly<Record<DiscussionPersonaRoleScope, string>> = {
  any: '공통',
  debater: '토론자',
  moderator: '중재자',
  a: '참가자 A',
  b: '참가자 B',
  triad: '3인 세트',
  pack: '다자 팩',
};

export function formatPersonaRoleScopeLabel(scope: DiscussionPersonaRoleScope): string {
  return ROLE_SCOPE_LABELS[scope];
}

export function primaryPersonaCategory(persona: DiscussionPersonaItem): string {
  const first = persona.categories?.find((cat) => cat.trim().length > 0)?.trim();
  if (first !== undefined) {
    return first;
  }
  return persona.builtIn ? '소프트웨어·아키텍처' : '미분류';
}

export function formatPersonaSubtitle(persona: DiscussionPersonaItem): string {
  const category = primaryPersonaCategory(persona);
  const roleLabel = formatPersonaRoleScopeLabel(persona.roleScope);
  const originLabel = persona.builtIn ? '기본 라이브러리' : '사용자 등록';
  return `${category} · ${roleLabel} · ${originLabel}`;
}

export function buildDerivedPersonaToml(persona: DiscussionPersonaItem): {
  readonly fileName: string;
  readonly toml: string;
} {
  const nextId = `${persona.personaId}-custom`.slice(0, 64);
  const category = primaryPersonaCategory(persona).replaceAll('"', '\\"');
  const escapedName = `${persona.displayName} (맞춤)`.replaceAll('"', '\\"');
  const escapedDesc = persona.description.replaceAll('"', '\\"');
  if (persona.seats !== null) {
    return {
      fileName: `${nextId}.toml`,
      toml: `schema_version = 1\nid = "${nextId}"\ndisplay_name = "${escapedName}"\ndescription = "${escapedDesc}"\nrole_scope = "${persona.roleScope}"\ncategories = ["${category}"]\n\n[seats]\na = """\n${persona.seats.a}\n"""\nmoderator = """\n${persona.seats.moderator}\n"""\nb = """\n${persona.seats.b}\n"""`,
    };
  }
  return {
    fileName: `${nextId}.toml`,
    toml: `schema_version = 1\nid = "${nextId}"\ndisplay_name = "${escapedName}"\ndescription = "${escapedDesc}"\nrole_scope = "${persona.roleScope}"\ncategories = ["${category}"]\ninstructions = """\n${persona.instructions}\n"""`,
  };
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

export function filterSinglePersonasForSeat(
  personas: readonly DiscussionPersonaItem[],
  role: 'a' | 'moderator' | 'b',
): readonly DiscussionPersonaItem[] {
  return personas.filter(
    (item) =>
      item.roleScope === 'any' ||
      item.roleScope === role ||
      (role !== 'moderator' && item.roleScope === 'debater'),
  );
}

export function filterPackPersonas(
  personas: readonly DiscussionPersonaItem[],
): readonly DiscussionPersonaItem[] {
  return personas.filter((item) => item.roleScope === 'triad' || item.roleScope === 'pack');
}
