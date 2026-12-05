import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DiscussionPersonaItem, UpsertDiscussionPersonaRequest } from '../../src/renderer/api/types';
import { DiscussionPackBuilderPanel } from '../../src/renderer/components/center/DiscussionPackBuilderPanel';
import { DiscussionPersonaBrowserPanel } from '../../src/renderer/components/center/DiscussionPersonaBrowserPanel';
import { PersonaManagementWorkbench } from '../../src/renderer/components/center/PersonaManagementWorkbench';
import { createEmptyPackBuilderDraft } from '../../src/renderer/components/center/discussionPackSerializer';
import {
  DISCUSSION_PERSONA_CATEGORY_SUGGESTIONS,
  formatPersonaCategoryLabel,
} from '../../src/renderer/components/center/personaCategoryHelpers';
import {
  applyPersonaCategoryToToml,
  readPersonaCategoriesFromToml,
} from '../../src/renderer/components/center/personaTomlCategoryHelpers';
import {
  applyPersonaBindingToToml,
  readPersonaBindingFromToml,
} from '../../src/renderer/components/center/personaTomlBindingHelpers';
import {
  escapeTomlBasicString,
  splitTomlArrayItems,
  stripTomlInlineComment,
  unescapeTomlBasicString,
} from '../../src/renderer/components/center/personaTomlLineScanner';
import { validatePersonaTomlDraft } from '../../src/renderer/components/center/personaTomlValidator';
import { i18n } from '../../src/renderer/i18n';

const BUILTIN_MODERATOR: DiscussionPersonaItem = {
  personaId: 'business-neutral-moderator',
  displayName: '창업·비즈니스 중립 중재자',
  description: '창업 전략 토론을 중립적으로 정리',
  roleScope: 'moderator',
  categories: ['창업·전략'],
  instructions: '중립 진행',
  seats: null,
  builtIn: true,
  updatedAtMs: 1_700_000_000_000,
};

const CUSTOM_GENERAL_MODERATOR: DiscussionPersonaItem = {
  personaId: 'neutral-steering-moderator',
  displayName: '범용 중립 스티어링 중재자',
  description: '주제 이탈을 방지하는 범용 중재자',
  roleScope: 'moderator',
  categories: ['미분류'],
  instructions: '주제 정렬과 균형 발언을 유지합니다.',
  seats: null,
  builtIn: false,
  updatedAtMs: 1_700_000_000_000,
};

const BUILTIN_CUSTOMER_DEBATER: DiscussionPersonaItem = {
  personaId: 'customer-validator',
  displayName: '고객 검증가',
  description: '고객 문제와 구매 행동을 검증',
  roleScope: 'debater',
  categories: ['고객·성장'],
  instructions: '고객 증거를 요구합니다.',
  seats: null,
  builtIn: true,
  updatedAtMs: 1_700_000_000_000,
};

const BUILTIN_DEV_DEBATER: DiscussionPersonaItem = {
  personaId: 'pragmatic-builder',
  displayName: '실용주의 시스템 엔지니어',
  description: '단순하고 검증 가능한 구현 제안',
  roleScope: 'any',
  categories: ['소프트웨어·개발'],
  instructions: '검증 가능한 변경만 제안합니다.',
  seats: null,
  builtIn: true,
  updatedAtMs: 1_700_000_000_000,
};

const SECURITY_PACK: DiscussionPersonaItem = {
  personaId: 'triad-adversarial-audit',
  displayName: '3인 공방 감사 팩',
  description: '구현파 vs 레드팀 vs RFC 의장',
  roleScope: 'triad',
  categories: ['보안·복구'],
  instructions: '보안 감사 팩',
  seats: { a: 'pragmatic-builder', moderator: 'business-neutral-moderator', b: 'customer-validator' },
  builtIn: true,
  updatedAtMs: 1_700_000_000_000,
};

const STRATEGY_PACK: DiscussionPersonaItem = {
  personaId: 'pack-startup-launch',
  displayName: '창업 전략 출시 검증 팩',
  description: '시장 가설과 실행 전략 검증',
  roleScope: 'pack',
  categories: ['창업·전략'],
  instructions: '전략 팩',
  seats: { a: 'pragmatic-builder', moderator: 'business-neutral-moderator', b: 'customer-validator' },
  builtIn: false,
  updatedAtMs: 1_700_000_000_000,
};

const ALL_FIXTURE_PERSONAS: readonly DiscussionPersonaItem[] = [
  BUILTIN_MODERATOR,
  CUSTOM_GENERAL_MODERATOR,
  BUILTIN_CUSTOMER_DEBATER,
  BUILTIN_DEV_DEBATER,
  SECURITY_PACK,
  STRATEGY_PACK,
];

describe('Round 36 — Persona fine-grained categorization, setup pack filter, TOML category control & in-place edit', () => {
  afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('ko');
    vi.restoreAllMocks();
  });

  it('localizes all 6 canonical categories including 범용·중재 and preserves legacy category labels', async () => {
    expect(DISCUSSION_PERSONA_CATEGORY_SUGGESTIONS).toEqual([
      '소프트웨어·개발',
      '보안·복구',
      '창업·전략',
      '고객·성장',
      '운영·재무',
      '범용·중재',
    ]);

    await i18n.changeLanguage('ko');
    expect(formatPersonaCategoryLabel('범용·중재', i18n.t)).toBe('범용·중재');
    expect(formatPersonaCategoryLabel('보안·복구', i18n.t)).toBe('보안·복구');
    expect(formatPersonaCategoryLabel('창업·비즈니스', i18n.t)).toBe('창업·비즈니스');

    await i18n.changeLanguage('en');
    expect(formatPersonaCategoryLabel('범용·중재', i18n.t)).toBe('General & moderation');
    expect(formatPersonaCategoryLabel('소프트웨어·개발', i18n.t)).toBe('Software & development');
    expect(formatPersonaCategoryLabel('보안·복구', i18n.t)).toBe('Security & recovery');
    expect(formatPersonaCategoryLabel('창업·전략', i18n.t)).toBe('Startups & strategy');
    expect(formatPersonaCategoryLabel('고객·성장', i18n.t)).toBe('Customers & growth');
    expect(formatPersonaCategoryLabel('운영·재무', i18n.t)).toBe('Operations & finance');
    expect(formatPersonaCategoryLabel('창업·비즈니스', i18n.t)).toBe('Startups & business');
  });

  it('filters setup browser categories by active role on Personas tab and supports category filtering on Packs tab', () => {
    const individuals = [BUILTIN_MODERATOR, BUILTIN_CUSTOMER_DEBATER, BUILTIN_DEV_DEBATER];
    const packs = [SECURITY_PACK, STRATEGY_PACK];

    const { rerender } = render(
      <DiscussionPersonaBrowserPanel
        activeTab="personas"
        onChangeTab={() => undefined}
        roleFilter="moderator"
        onChangeRoleFilter={() => undefined}
        activeTargetLabel={null}
        onClearTarget={() => undefined}
        individualPersonas={individuals}
        triadPersonas={packs}
        assignedPersonaIds={new Set()}
        selectedTriadPersonaId={null}
        canAddMoreDebaters={true}
        onAssignPersona={() => undefined}
        onApplyTriadPersona={() => undefined}
      />,
    );

    // Moderator role matches `창업·전략` and `소프트웨어·개발` (any), NOT debater-only `고객·성장`.
    const personaCatBar = screen.getByTestId('discussion-setup-persona-categories');
    expect(personaCatBar.textContent).toContain('창업·전략');
    expect(personaCatBar.textContent).toContain('소프트웨어·개발');
    expect(personaCatBar.textContent).not.toContain('고객·성장');
    expect(
      screen.getByTestId('discussion-persona-category-badge-business-neutral-moderator').textContent,
    ).toBe('창업·전략');

    rerender(
      <DiscussionPersonaBrowserPanel
        activeTab="packs"
        onChangeTab={() => undefined}
        roleFilter="moderator"
        onChangeRoleFilter={() => undefined}
        activeTargetLabel={null}
        onClearTarget={() => undefined}
        individualPersonas={individuals}
        triadPersonas={packs}
        assignedPersonaIds={new Set()}
        selectedTriadPersonaId={null}
        canAddMoreDebaters={true}
        onAssignPersona={() => undefined}
        onApplyTriadPersona={() => undefined}
      />,
    );

    const packCatBar = screen.getByTestId('discussion-setup-pack-categories');
    expect(packCatBar.textContent).toContain('보안·복구');
    expect(packCatBar.textContent).toContain('창업·전략');
    expect(screen.getByTestId('discussion-setup-pack-count').textContent).toContain('2');
    expect(
      screen.getByTestId('discussion-triad-pack-category-badge-triad-adversarial-audit').textContent,
    ).toBe('보안·복구');

    fireEvent.click(screen.getByRole('button', { name: '보안·복구' }));
    expect(screen.getByTestId('discussion-setup-pack-count').textContent).toContain('1');
    expect(screen.getByTestId('discussion-triad-persona-triad-adversarial-audit')).toBeTruthy();
    expect(screen.queryByTestId('discussion-triad-persona-pack-startup-launch')).toBeNull();
  });

  it('syncs top-level TOML categories safely without corrupting multiline instructions or [seats]', () => {
    const sampleToml = [
      'schema_version = 1',
      'id = "custom-audit"',
      'display_name = "감사관"',
      'description = "테스트"',
      'role_scope = "triad"',
      'instructions = """',
      'categories = ["body-must-stay-untouched"]',
      '본문 지침입니다.',
      '"""',
      '',
      '[seats]',
      'a = "pragmatic-builder"',
      'moderator = "business-neutral-moderator"',
      'b = "customer-validator"',
    ].join('\n');

    expect(readPersonaCategoriesFromToml(sampleToml)).toEqual([]);
    const updated = applyPersonaCategoryToToml(sampleToml, '보안·복구');
    expect(readPersonaCategoriesFromToml(updated)).toEqual(['보안·복구']);
    expect(updated).toContain('categories = ["보안·복구"]\ninstructions = """');
    expect(updated).toContain('categories = ["body-must-stay-untouched"]');
    expect(updated).toContain('[seats]\na = "pragmatic-builder"');

    const replaced = applyPersonaCategoryToToml(updated, '범용·중재');
    expect(readPersonaCategoriesFromToml(replaced)).toEqual(['범용·중재']);
    expect(replaced).not.toContain('categories = ["보안·복구"]');

    // Default bindings share the same multiline-safe scanner: a `[공통 토론 원칙]` body line must
    // not end the top-level scope, so a binding written after `instructions` is replaced, not duplicated.
    const bindingAfterInstructions = [
      'schema_version = 1',
      'id = "custom-binder"',
      'role_scope = "debater"',
      'instructions = """',
      '[공통 토론 원칙]',
      'default_model = "body-must-stay-untouched"',
      '"""',
      'default_profile = "old-profile"',
    ].join('\n');
    expect(readPersonaBindingFromToml(bindingAfterInstructions).profileRef).toBe('old-profile');
    const rebound = applyPersonaBindingToToml(bindingAfterInstructions, {
      ...readPersonaBindingFromToml(bindingAfterInstructions),
      profileRef: 'new-profile',
    });
    expect(rebound.match(/^default_profile = /gm)).toHaveLength(1);
    expect(rebound).toContain('default_profile = "new-profile"\ninstructions = """');
    expect(rebound).toContain('default_model = "body-must-stay-untouched"');
  });

  it('supports 1-click TOML category edit and overwrite save for custom personas while failing closed on duplicates', async () => {
    const savedRequests: UpsertDiscussionPersonaRequest[] = [];
    const onUpsert = vi.fn((req: UpsertDiscussionPersonaRequest) => {
      savedRequests.push(req);
      return Promise.resolve();
    });

    render(
      <PersonaManagementWorkbench
        personas={ALL_FIXTURE_PERSONAS}
        profiles={[]}
        onUpsert={onUpsert}
        onDelete={() => Promise.resolve()}
        onRefresh={() => undefined}
      />,
    );

    // Built-in persona row must NOT expose in-place edit button
    fireEvent.click(screen.getByTestId('toggle-persona-instructions-business-neutral-moderator'));
    expect(screen.queryByTestId('edit-persona-business-neutral-moderator')).toBeNull();

    // Custom persona row exposes `편집`
    fireEvent.click(screen.getByTestId('toggle-persona-instructions-neutral-steering-moderator'));
    fireEvent.click(screen.getByTestId('edit-persona-neutral-steering-moderator'));

    expect(screen.getByTestId('persona-source-caption').textContent).toContain(
      'neutral-steering-moderator',
    );
    expect(screen.getByTestId('save-persona-toml-btn').textContent).toBe('변경 사항 저장');

    // 1-click category chip updates TOML live
    fireEvent.click(screen.getByTestId('persona-toml-category-chip-범용·중재'));
    const textarea = screen.getByTestId('persona-toml-textarea');
    expect(textarea).toHaveProperty('value');
    const currentToml =
      textarea instanceof HTMLTextAreaElement ? textarea.value : '';
    expect(currentToml).toContain('categories = ["범용·중재"]');

    // Validate and save in-place overwrite
    fireEvent.click(screen.getByTestId('verify-persona-toml-btn'));
    expect(screen.getByTestId('persona-validation-preview')).toBeTruthy();

    fireEvent.click(screen.getByTestId('save-persona-toml-btn'));
    await vi.waitFor(() => {
      expect(onUpsert).toHaveBeenCalledTimes(1);
    });
    expect(savedRequests[0]?.overwrite).toBe(true);
    expect(savedRequests[0]?.fileName).toBe('neutral-steering-moderator.toml');
    expect(savedRequests[0]?.tomlContent).toContain('categories = ["범용·중재"]');

    // Fail-closed duplicate checks: non-edit mode rejects existing custom ID, and built-in ID can never be overwritten
    const duplicateInCreate = validatePersonaTomlDraft(currentToml, ALL_FIXTURE_PERSONAS);
    expect(duplicateInCreate.ok).toBe(false);
    const builtInEditAttempt = validatePersonaTomlDraft(
      currentToml.replace('id = "neutral-steering-moderator"', 'id = "business-neutral-moderator"'),
      ALL_FIXTURE_PERSONAS,
      'business-neutral-moderator',
    );
    expect(builtInEditAttempt.ok).toBe(false);
  });

  it('offers 1-click category suggestion pills in Pack Builder defaulting to 창업·전략', () => {
    const initialDraft = createEmptyPackBuilderDraft({
      catalog: ALL_FIXTURE_PERSONAS,
      profiles: [],
      existingIds: new Set(ALL_FIXTURE_PERSONAS.map((item) => item.personaId)),
    });
    expect(initialDraft.category).toBe('창업·전략');

    render(
      <DiscussionPackBuilderPanel
        initialDraft={initialDraft}
        personas={ALL_FIXTURE_PERSONAS}
        profiles={[]}
        moderatorPrompts={[]}
        onSave={() => Promise.resolve()}
      />,
    );

    const categoryInput = screen.getByTestId('discussion-pack-builder-category');
    expect(categoryInput).toHaveProperty('value', '창업·전략');

    fireEvent.click(screen.getByTestId('pack-builder-category-pill-보안·복구'));
    expect(categoryInput).toHaveProperty('value', '보안·복구');
  });

  it('hardens personaTomlLineScanner against CR/control-char injection, double-backslash quotes, and unescape ordering', () => {
    expect(escapeTomlBasicString('safe\r\ninjected\u0000\u0007"\\')).toBe('safe  injected\\"\\\\');
    expect(unescapeTomlBasicString('literal\\\\n and real\\nline')).toBe(
      'literal\\n and real\nline',
    );
    expect(stripTomlInlineComment('"ends-with-backslash\\\\" # trailing comment')).toBe(
      '"ends-with-backslash\\\\"',
    );
    expect(stripTomlInlineComment('"escaped \\"# hash" # trailing')).toBe('"escaped \\"# hash"');
    expect(splitTomlArrayItems('"a\\\\", "b,c", "d\\"e"')).toEqual([
      '"a\\\\"',
      '"b,c"',
      '"d\\"e"',
    ]);
  });
});
