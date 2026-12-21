import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WireDecodeError } from '../../src/shared/decode';
import { decodeDiscussionPersonaItem } from '../../src/renderer/api/decoders';
import type {
  DiscussionPersonaItem,
  ModeratorSystemPromptItem,
  UpsertDiscussionPersonaRequest,
} from '../../src/renderer/api/types';
import type { ModelAvailability } from '../../src/renderer/config/modelAvailability';
import { DiscussionRoom } from '../../src/renderer/components/center/DiscussionRoom';
import { PersonaManagementWorkbench } from '../../src/renderer/components/center/PersonaManagementWorkbench';
import { validatePersonaTomlDraft } from '../../src/renderer/components/center/personaTomlValidator';

const MODERATOR_PROMPTS: readonly ModeratorSystemPromptItem[] = [
  {
    promptId: 'inquiry',
    displayName: '탐구형 합의',
    description: '근거 비교와 쟁점 수렴',
    protocolKind: 'inquiry',
    instructions: '쟁점을 구조화하고 근거를 비교합니다.',
    builtIn: true,
    sha256: 'sha256-inquiry',
    updatedAtMs: 100,
  },
  {
    promptId: 'debate',
    displayName: '비판적 토론',
    description: '반론 검증과 리스크 점검',
    protocolKind: 'comparison',
    instructions: '각 주장의 약점과 대안을 검증합니다.',
    builtIn: true,
    sha256: 'sha256-debate',
    updatedAtMs: 100,
  },
];

const CATALOG_PERSONAS: readonly DiscussionPersonaItem[] = [
  {
    personaId: 'rfc-chief-architect',
    displayName: 'RFC 수석 아키텍트',
    description: '아키텍처 쟁점을 구조화하는 중재자',
    roleScope: 'moderator',
    categories: ['소프트웨어·아키텍처'],
    instructions: '설계 트레이드오프를 정리합니다.',
    seats: null,
    builtIn: true,
    updatedAtMs: 100,
  },
  {
    personaId: 'pragmatic-builder',
    displayName: '실용주의 엔지니어',
    description: '구현 가능성과 출시 속도 중심',
    roleScope: 'debater',
    categories: ['소프트웨어·아키텍처'],
    instructions: '단계적 구현 계획을 제시합니다.',
    seats: null,
    builtIn: true,
    updatedAtMs: 100,
  },
  {
    personaId: 'gtm-strategist',
    displayName: 'GTM 전략가',
    description: '시장 진입과 가격 전략 분석',
    roleScope: 'debater',
    categories: ['창업·비즈니스'],
    instructions: '고객 세그먼트와 전환 퍼널을 점검합니다.',
    seats: null,
    builtIn: true,
    updatedAtMs: 100,
  },
  {
    personaId: 'security-redteam',
    displayName: '보안 레드팀',
    description: '권한 경계와 실패 시나리오 점검',
    roleScope: 'debater',
    categories: ['소프트웨어·아키텍처'],
    instructions: '공격 표면과 실패 모드를 검증합니다.',
    seats: null,
    builtIn: true,
    updatedAtMs: 100,
  },
  {
    personaId: 'builtin-triad',
    displayName: '기본 3인 공방 팩',
    description: '기본 내장 토론 팩',
    roleScope: 'triad',
    categories: ['소프트웨어·아키텍처'],
    instructions: '기본 팩 지침',
    seats: {
      a: 'pragmatic-builder',
      moderator: 'rfc-chief-architect',
      b: 'security-redteam',
    },
    builtIn: true,
    updatedAtMs: 100,
  },
  {
    personaId: 'custom-growth-pack',
    displayName: 'SaaS 출시 검증 3인 팩',
    description: '출시·GTM 풀 프리셋 커스텀 3인 팩',
    roleScope: 'pack',
    categories: ['창업·비즈니스'],
    instructions: '각 좌석 관점으로 출시 리스크를 검증합니다.',
    seats: {
      a: 'pragmatic-builder',
      moderator: 'rfc-chief-architect',
      b: 'gtm-strategist',
    },
    packDefaults: {
      moderatorPromptId: 'debate',
      maxRounds: 5,
      enableWebSearch: false,
    },
    seatConfigs: [
      {
        seat: 'moderator',
        personaId: 'rfc-chief-architect',
        provider: 'codex',
        modelId: 'gpt-6-astra',
        effect: 'high',
        attachedSkills: ['$discussion-neutral-moderator'],
      },
      {
        seat: 'a',
        personaId: 'pragmatic-builder',
        provider: 'claude',
        modelId: 'claude-opus-5-5',
        effect: 'max',
        attachedSkills: ['$code-review'],
        assistantCount: 1,
        assistantProvider: 'codex',
        assistantModelId: 'gpt-6-astra',
        assistantEffect: 'medium',
        assistantSkills: [],
      },
      {
        seat: 'b',
        personaId: 'gtm-strategist',
        provider: 'codex',
        modelId: 'gpt-6.2-sol',
        effect: 'xhigh',
        attachedSkills: [],
        assistantCount: 0,
      },
    ],
    builtIn: false,
    updatedAtMs: 200,
  },
  {
    personaId: 'legacy-six-pack',
    displayName: '레거시 6인 다자 팩',
    description: '3자 토론 전환으로 숨겨져야 하는 다자 팩',
    roleScope: 'pack',
    categories: ['창업·비즈니스'],
    instructions: '다자 팩',
    seats: {
      a: 'pragmatic-builder',
      moderator: 'rfc-chief-architect',
      b: 'gtm-strategist',
      extraDebaters: ['security-redteam'],
    },
    builtIn: false,
    updatedAtMs: 150,
  },
];

function buildAvailabilityWithClaudeExhausted(): ReadonlyMap<string, ModelAvailability> {
  return new Map<string, ModelAvailability>([
    [
      'claude-opus-5-5',
      {
        modelId: 'claude-opus-5-5',
        status: 'exhausted',
        usable: false,
        group: 'claude',
        remainingPct: 0,
        resetsAtSec: null,
        badgeLabel: '0%',
        resetLabel: null,
        reasonText: 'Claude 주간 한도 소진',
      },
    ],
    [
      'gpt-6.2-sol',
      {
        modelId: 'gpt-6.2-sol',
        status: 'available',
        usable: true,
        group: 'codex',
        remainingPct: 82,
        resetsAtSec: null,
        badgeLabel: '82%',
        resetLabel: null,
        reasonText: null,
      },
    ],
    [
      'gpt-6-astra',
      {
        modelId: 'gpt-6-astra',
        status: 'available',
        usable: true,
        group: 'codex',
        remainingPct: 82,
        resetsAtSec: null,
        badgeLabel: '82%',
        resetLabel: null,
        reasonText: null,
      },
    ],
    [
      'gemini-4-carbon',
      {
        modelId: 'gemini-4-carbon',
        status: 'available',
        usable: true,
        group: 'gemini',
        remainingPct: 90,
        resetsAtSec: null,
        badgeLabel: '90%',
        resetLabel: null,
        reasonText: null,
      },
    ],
  ]);
}

afterEach(() => {
  cleanup();
});

describe('Round 31/32 Visual 3-Seat Triad Discussion Pack Builder & Exact Model Apply', () => {
  it('creates a new 3-seat Triad full-preset pack from setup without overwrite=true and emits valid TOML', async () => {
    const savedRequests: UpsertDiscussionPersonaRequest[] = [];
    const onUpsertPersona = vi.fn((req: UpsertDiscussionPersonaRequest) => {
      savedRequests.push(req);
      return Promise.resolve();
    });

    render(
      <DiscussionRoom
        active
        discussionPersonas={CATALOG_PERSONAS}
        moderatorSystemPrompts={MODERATOR_PROMPTS}
        onUpsertPersona={onUpsertPersona}
      />,
    );

    fireEvent.click(screen.getByTestId('discussion-packs-tab'));
    expect(screen.queryByTestId('discussion-triad-persona-legacy-six-pack')).toBeNull();
    fireEvent.click(screen.getByTestId('discussion-create-pack-btn'));

    const modal = screen.getByTestId('discussion-pack-builder-modal');
    expect(modal).toBeTruthy();
    expect(within(modal).queryByTestId('discussion-pack-builder-add-debater')).toBeNull();
    expect(within(modal).queryByTestId('discussion-pack-builder-add-blank-seat')).toBeNull();

    fireEvent.change(within(modal).getByTestId('discussion-pack-builder-name'), {
      target: { value: 'SaaS Launch Pack' },
    });
    expect(within(modal).getByTestId('discussion-pack-builder-id')).toHaveProperty(
      'value',
      'pack-saas-launch-pack',
    );

    fireEvent.click(within(modal).getByTestId('pack-builder-moderator-prompt-debate'));

    const seat0Assistants = within(modal).getByTestId('pack-builder-debater-assistant-count-0');
    fireEvent.click(within(seat0Assistants).getByRole('button', { name: '1명' }));

    fireEvent.click(within(modal).getByTestId('discussion-pack-builder-save-btn'));

    await waitFor(() => {
      expect(onUpsertPersona).toHaveBeenCalledTimes(1);
    });

    const req = savedRequests[0];
    expect(req).toBeDefined();
    expect(req?.overwrite).not.toBe(true);
    expect(req?.fileName).toBe('pack-saas-launch-pack.toml');
    expect(req?.tomlContent).toContain('role_scope = "pack"');
    expect(req?.tomlContent).toContain('[seats]');
    expect(req?.tomlContent).not.toContain('extra_debaters');
    expect(req?.tomlContent).toContain('[pack_defaults]');
    expect(req?.tomlContent).toContain('moderator_prompt_id = "debate"');
    expect(req?.tomlContent).toContain('[[seat_configs]]');
    expect(req?.tomlContent).not.toContain('seat = "extra_0"');
    expect(req?.tomlContent).toContain('assistant_count = 1');

    const validated = validatePersonaTomlDraft(req?.tomlContent ?? '', CATALOG_PERSONAS);
    expect(validated.ok).toBe(true);
  });

  it('supports inline edit (overwrite=true + locked ID), built-in clone (no overwrite), delete, and save-current-setup', async () => {
    const savedRequests: UpsertDiscussionPersonaRequest[] = [];
    const onUpsertPersona = vi.fn((req: UpsertDiscussionPersonaRequest) => {
      savedRequests.push(req);
      return Promise.resolve();
    });
    const onDeletePersona = vi.fn(() => Promise.resolve());

    render(
      <DiscussionRoom
        active
        discussionPersonas={CATALOG_PERSONAS}
        moderatorSystemPrompts={MODERATOR_PROMPTS}
        onUpsertPersona={onUpsertPersona}
        onDeletePersona={onDeletePersona}
      />,
    );

    fireEvent.click(screen.getByTestId('discussion-packs-tab'));

    // 1. Edit existing custom pack -> ID locked & overwrite: true
    fireEvent.click(screen.getByTestId('discussion-edit-pack-custom-growth-pack'));
    const editModal = screen.getByTestId('discussion-pack-builder-modal');
    const editIdInput = within(editModal).getByTestId('discussion-pack-builder-id');
    expect(editIdInput).toHaveProperty('disabled', true);
    expect(editIdInput).toHaveProperty('value', 'custom-growth-pack');
    fireEvent.change(within(editModal).getByTestId('discussion-pack-builder-name'), {
      target: { value: 'SaaS 출시 검증 3인 팩 v2' },
    });
    fireEvent.click(within(editModal).getByTestId('discussion-pack-builder-save-btn'));

    await waitFor(() => {
      expect(savedRequests).toHaveLength(1);
    });
    expect(savedRequests[0]?.overwrite).toBe(true);
    expect(savedRequests[0]?.tomlContent).toContain('id = "custom-growth-pack"');

    // 2. Clone built-in pack -> editable copy ID & overwrite NOT true
    fireEvent.click(screen.getByTestId('discussion-clone-pack-builtin-triad'));
    const cloneModal = screen.getByTestId('discussion-pack-builder-modal');
    const cloneIdInput = within(cloneModal).getByTestId('discussion-pack-builder-id');
    expect(cloneIdInput).toHaveProperty('disabled', false);
    expect(cloneIdInput).toHaveProperty('value', 'builtin-triad-copy');
    fireEvent.click(within(cloneModal).getByTestId('discussion-pack-builder-save-btn'));

    await waitFor(() => {
      expect(savedRequests).toHaveLength(2);
    });
    expect(savedRequests[1]?.overwrite).not.toBe(true);
    expect(savedRequests[1]?.tomlContent).toContain('id = "builtin-triad-copy"');

    // 3. Delete custom pack -> invokes onDeletePersona
    fireEvent.click(screen.getByTestId('discussion-delete-pack-custom-growth-pack'));
    await waitFor(() => {
      expect(onDeletePersona).toHaveBeenCalledWith('custom-growth-pack');
    });

    // 4. Save current setup as pack -> rejects blank seat B persona, then saves cleanly without overwrite
    fireEvent.click(screen.getByTestId('discussion-save-current-pack-btn'));
    const setupModal = screen.getByTestId('discussion-pack-builder-modal');
    fireEvent.change(within(setupModal).getByTestId('discussion-pack-builder-name'), {
      target: { value: '현재 구성 스냅샷' },
    });
    fireEvent.change(within(setupModal).getByTestId('pack-builder-moderator-persona'), {
      target: { value: 'rfc-chief-architect' },
    });
    fireEvent.change(within(setupModal).getByTestId('pack-builder-debater-persona-0'), {
      target: { value: 'pragmatic-builder' },
    });
    // Default Triad setup has 2 debaters -> saving before assigning debater-1 surfaces validation error
    fireEvent.click(within(setupModal).getByTestId('discussion-pack-builder-save-btn'));
    expect(within(setupModal).getByTestId('discussion-pack-builder-error').textContent).toBe(
      '토론자 2의 페르소나를 선택해 주세요.',
    );

    fireEvent.change(within(setupModal).getByTestId('pack-builder-debater-persona-1'), {
      target: { value: 'gtm-strategist' },
    });
    fireEvent.click(within(setupModal).getByTestId('discussion-pack-builder-save-btn'));

    await waitFor(() => {
      expect(savedRequests).toHaveLength(3);
    });
    expect(savedRequests[2]?.overwrite).not.toBe(true);
    expect(savedRequests[2]?.tomlContent).toContain('[pack_defaults]');
    expect(savedRequests[2]?.tomlContent).toContain('[[seat_configs]]');
    expect(savedRequests[2]?.tomlContent).not.toContain('extra_debaters');
  });

  it('Decision A2: applying a full-preset pack preserves exact quota-exhausted models without silent replacement and surfaces one-click swap', () => {
    render(
      <DiscussionRoom
        active
        discussionPersonas={CATALOG_PERSONAS}
        moderatorSystemPrompts={MODERATOR_PROMPTS}
        modelAvailability={buildAvailabilityWithClaudeExhausted()}
      />,
    );

    fireEvent.click(screen.getByTestId('discussion-packs-tab'));
    expect(
      screen.getByTestId('discussion-triad-pack-preset-badge-custom-growth-pack').textContent,
    ).toContain('3석');

    fireEvent.click(screen.getByTestId('discussion-triad-persona-custom-growth-pack'));

    // Exact exhausted model (claude-opus-5-5 / max) is preserved on seat A (NO silent auto-swap)
    const seatACard = screen.getByTestId('discussion-seat-a');
    expect(seatACard.textContent).toContain('Claude Opus 5.5');
    expect(screen.getByTestId('discussion-seat-blocked-a').textContent).toContain(
      'Claude 주간 한도 소진',
    );

    // Top one-click swap button appears so the user explicitly decides
    const swapBtn = screen.getByTestId('discussion-auto-replace-blocked-btn');
    expect(swapBtn).toBeTruthy();

    // Seat B and pack defaults are restored accurately (strictly 2 debaters)
    expect(screen.getByTestId('discussion-seat-b').textContent).toContain('GTM 전략가');
    expect(screen.queryByTestId('discussion-roster-seat-seat-3')).toBeNull();
    expect(screen.getByTestId('discussion-max-rounds-select')).toHaveProperty('value', '5');
    expect(screen.getByTestId('discussion-web-search-toggle').getAttribute('data-active')).toBe(
      'false',
    );

    // User clicks one-click swap -> blocked seat is replaced cleanly
    fireEvent.click(swapBtn);
    expect(screen.queryByTestId('discussion-seat-blocked-a')).toBeNull();
  });

  it('mounts Pack Builder in Settings PersonaManagementWorkbench for edit (overwrite=true) and built-in clone', async () => {
    const onDelete = vi.fn<(personaId: string) => Promise<void>>().mockResolvedValue(undefined);
    const savedRequests: UpsertDiscussionPersonaRequest[] = [];
    const onUpsert = vi.fn((req: UpsertDiscussionPersonaRequest) => {
      savedRequests.push(req);
      return Promise.resolve();
    });

    render(
      <PersonaManagementWorkbench
        personas={CATALOG_PERSONAS}
        moderatorPrompts={MODERATOR_PROMPTS}
        onUpsert={onUpsert}
        onDelete={onDelete}
        onRefresh={vi.fn()}
      />,
    );

    // Open custom pack in builder -> edit mode with overwrite: true
    fireEvent.click(screen.getByTestId('persona-catalog-tab-packs'));
    fireEvent.click(screen.getByTestId('open-pack-builder-custom-growth-pack'));

    expect(
      screen.getByTestId('persona-workbench-mode-pack').getAttribute('aria-pressed'),
    ).toBe('true');
    expect(screen.getByTestId('discussion-pack-builder-id')).toHaveProperty('disabled', true);
    expect(screen.getByTestId('open-pack-builder-custom-growth-pack').getAttribute('aria-current')).toBe('true');
    fireEvent.click(screen.getByTestId('discussion-pack-builder-save-btn'));

    await waitFor(() => {
      expect(savedRequests).toHaveLength(1);
    });
    expect(savedRequests[0]?.overwrite).toBe(true);

    // Open built-in pack in builder -> clone mode without overwrite: true
    fireEvent.click(screen.getByTestId('open-pack-builder-builtin-triad'));

    expect(screen.getByTestId('discussion-pack-builder-id')).toHaveProperty('disabled', false);
    fireEvent.click(screen.getByTestId('discussion-pack-builder-save-btn'));

    await waitFor(() => {
      expect(savedRequests).toHaveLength(2);
      expect(screen.getByTestId('discussion-pack-builder-id')).toHaveProperty('disabled', true);
      expect(screen.getByTestId('discussion-pack-builder-save-btn')).toHaveProperty('disabled', false);
    });
    expect(savedRequests[1]?.overwrite).not.toBe(true);

    // Saving the clone again must overwrite the pack it just created, not re-create it (duplicate id).
    fireEvent.click(screen.getByTestId('discussion-pack-builder-save-btn'));
    await waitFor(() => {
      expect(savedRequests).toHaveLength(3);
    });
    expect(savedRequests[2]?.overwrite).toBe(true);
    expect(screen.queryByTestId('discussion-pack-builder-error')).toBeNull();
    expect(screen.getByTestId('discussion-pack-builder-id')).toHaveProperty('disabled', true);

    // Deleting the pack open in the builder drops edit mode, so a later save cannot silently re-create it.
    fireEvent.click(screen.getByTestId('open-pack-builder-custom-growth-pack'));
    fireEvent.click(screen.getByTestId('delete-persona-custom-growth-pack'));
    fireEvent.click(screen.getByTestId('delete-persona-custom-growth-pack'));
    await waitFor(() => {
      expect(onDelete).toHaveBeenCalledWith('custom-growth-pack');
    });
    await waitFor(() => {
      expect(screen.getByTestId('discussion-pack-builder-id')).toHaveProperty('disabled', false);
    });
    expect(screen.getByTestId('open-pack-builder-custom-growth-pack').getAttribute('aria-current')).toBeNull();
    expect(screen.getByTestId('persona-success-banner')).toBeTruthy();
  });

  it('enforces fail-closed validation and wire decoding for pack_defaults and seat_configs', () => {
    const invalidNonPackToml = [
      'schema_version = 1',
      'id = "bad-non-pack"',
      'display_name = "잘못된 단일 페르소나"',
      'description = "단일 페르소나에 팩 섹션 혼입"',
      'role_scope = "debater"',
      'instructions = "지침"',
      '',
      '[pack_defaults]',
      'max_rounds = 4',
    ].join('\n');
    expect(validatePersonaTomlDraft(invalidNonPackToml, CATALOG_PERSONAS).ok).toBe(false);

    const decoded = decodeDiscussionPersonaItem({
      personaId: 'pack-wire-ok',
      displayName: 'Wire Pack',
      description: 'desc',
      roleScope: 'pack',
      instructions: 'inst',
      seats: { a: 'pragmatic-builder', moderator: 'rfc-chief-architect', b: 'gtm-strategist' },
      packDefaults: { moderatorPromptId: 'debate', maxRounds: 6, enableWebSearch: false },
      seatConfigs: [
        {
          seat: 'a',
          personaId: 'pragmatic-builder',
          provider: 'claude',
          modelId: 'claude-opus-5-5',
          effect: 'max',
          attachedSkills: ['$code-review'],
          assistantCount: 2,
          assistantProvider: 'codex',
          assistantModelId: 'gpt-6-astra',
          assistantEffect: 'medium',
          assistantSkills: ['$deepsearch'],
        },
      ],
      builtIn: false,
      updatedAtMs: 123,
    });
    expect(decoded.packDefaults).toEqual({
      moderatorPromptId: 'debate',
      maxRounds: 6,
      enableWebSearch: false,
    });
    expect(decoded.seatConfigs?.[0]?.assistantCount).toBe(2);

    expect(() =>
      decodeDiscussionPersonaItem({
        personaId: 'pack-wire-bad-seat',
        displayName: 'Bad Seat',
        description: 'desc',
        roleScope: 'pack',
        instructions: '',
        seats: { a: 'p1', moderator: 'm1', b: 'p2' },
        seatConfigs: [{ seat: 'extra_99' }],
        builtIn: false,
        updatedAtMs: 123,
      }),
    ).toThrow(WireDecodeError);

    expect(() =>
      decodeDiscussionPersonaItem({
        personaId: 'pack-wire-bad-rounds',
        displayName: 'Bad Rounds',
        description: 'desc',
        roleScope: 'pack',
        instructions: '',
        seats: { a: 'p1', moderator: 'm1', b: 'p2' },
        packDefaults: { maxRounds: 99 },
        builtIn: false,
        updatedAtMs: 123,
      }),
    ).toThrow(WireDecodeError);
  });
});
