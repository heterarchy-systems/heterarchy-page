import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeDiscussionPersonaItem } from '../../src/renderer/api/discussionCatalogDecoders';
import type {
  CreateDiscussionSessionRequest,
  DiscussionHarnessTemplate,
  DiscussionPersonaItem,
  DiscussionSessionResponse,
} from '../../src/renderer/api/types';
import {
  DiscussionRoom,
  type DiscussionRoomClient,
} from '../../src/renderer/components/center/DiscussionRoom';
import { defaultDiscussionPersonaAssignmentsStore } from '../../src/renderer/stores/discussionPersonaAssignmentsStore';

beforeEach(() => {
  defaultDiscussionPersonaAssignmentsStore.resetAll();
});

afterEach(() => {
  defaultDiscussionPersonaAssignmentsStore.resetAll();
  cleanup();
});

const SAMPLE_PERSONAS: readonly DiscussionPersonaItem[] = [
  {
    personaId: 'customer-validator',
    displayName: '고객 검증가',
    description: '고객의 실제 문제와 구매 의사를 확인합니다.',
    roleScope: 'debater',
    categories: ['창업·비즈니스'],
    instructions: '고객 근거 중심으로 검증한다.',
    seats: null,
    builtIn: true,
    updatedAtMs: 1_796_000_000_000,
  },
  {
    personaId: 'startup-strategist',
    displayName: '창업 전략가',
    description: '기회·시장·자원 중 어디에 집중할지 검토합니다.',
    roleScope: 'debater',
    categories: ['창업·비즈니스'],
    instructions: '시장과 집중 전략을 검토한다.',
    seats: null,
    builtIn: true,
    updatedAtMs: 1_796_000_000_000,
  },
  {
    personaId: 'biz-neutral-moderator',
    displayName: '창업·비즈니스 중립 중재자',
    description: '가설과 사실을 구분해 공정하게 중재합니다.',
    roleScope: 'moderator',
    categories: ['창업·비즈니스'],
    instructions: '철저한 중립으로 쟁점을 정리한다.',
    seats: null,
    builtIn: true,
    updatedAtMs: 1_796_000_000_000,
  },
  {
    personaId: 'startup-triad-pack',
    displayName: '창업 검증 3인 팩',
    description: '고객 검증가, 창업 전략가, 중립 중재자 세트',
    roleScope: 'triad',
    categories: ['창업·비즈니스'],
    instructions: '',
    seats: {
      a: 'customer-validator',
      moderator: 'biz-neutral-moderator',
      b: 'startup-strategist',
    },
    builtIn: true,
    updatedAtMs: 1_796_000_000_000,
  },
];

function makeHarness(): DiscussionHarnessTemplate {
  return {
    schemaVersion: 1,
    harnessId: 'heterarchy-discussion-arena',
    version: '2.0.0',
    activePresetId: 'standard-debate',
    presets: [
      {
        id: 'standard-debate',
        displayName: '표준 3자 토론',
        description: '기본 3자 심층 토론',
        defaultMaxRounds: 4,
      },
    ],
    defaultMaxRounds: 4,
    system: {
      participantPreamble: '읽기 전용 근거 검증',
      untrustedTurnsGuard: '신뢰 경계',
      citationHarness: '인용 규약',
      injectedSteeringPrefix: '사용자 중재',
    },
    convergenceGate: {
      concludedTag: 'CONCLUDED',
      continueTag: 'CONTINUE_ROUND',
      gateInstructionTemplate: '현재 {{round}}/{{max_rounds}}',
      finalSynthesisInstruction: '최종 결론',
    },
    initialSteps: [
      {
        stepIndex: 0,
        round: 1,
        role: 'a',
        opening: true,
        convergenceGate: false,
        shortLabel: 'A 초안',
        title: '참가자 A 초안',
        instruction: '초안 작성',
      },
      {
        stepIndex: 1,
        round: 1,
        role: 'b',
        opening: true,
        convergenceGate: false,
        shortLabel: 'B 초안',
        title: '참가자 B 초안',
        instruction: '초안 작성',
      },
      {
        stepIndex: 2,
        round: 2,
        role: 'moderator',
        opening: false,
        convergenceGate: true,
        shortLabel: '최종 결론',
        title: '최종 종합 결론',
        instruction: '결론 도출',
      },
    ],
    adaptiveRoundSteps: [],
    humanFollowupSteps: [],
    injectedSteeringStep: {
      role: 'moderator',
      shortLabel: '스티어링',
      title: '방향 전환',
      instruction: '전환',
    },
  };
}

function makeSession(req: CreateDiscussionSessionRequest): DiscussionSessionResponse {
  return {
    sessionId: 'disc-r21-1',
    requestId: req.requestId ?? 'req-r21-1',
    title: req.goal,
    goal: req.goal,
    presetId: req.presetId ?? 'standard-debate',
    harnessVersion: '2.0.0',
    status: 'running',
    workspaceId: req.workspaceId,
    workspaceName: req.workspaceName,
    workspacePath: req.workspacePath,
    models: req.models,
    attachedSkills: req.attachedSkills,
    enableWebSearch: req.enableWebSearch,
    roundCounter: 1,
    maxRounds: req.maxRounds ?? 4,
    steps: makeHarness().initialSteps.map((s) => ({
      ...s,
      isSteering: false,
      status: 'pending',
    })),
    activeStep: {
      stepIndex: 0,
      role: 'a',
      model: req.models.a.id,
      label: 'A 초안',
      title: '참가자 A 초안',
      round: 1,
    },
    activeSteps: [],
    turns: [],
    liveEvents: [],
    unavailableMessage: null,
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 1,
    startedAtMs: 1_796_000_000_000,
    stepStartedAtMs: 1_796_000_000_000,
    createdAtMs: 1_796_000_000_000,
    updatedAtMs: 1_796_000_000_000,
  };
}

describe('Round 21 새 토론 구성 2-column workbench, persona browser, and per-seat / per-assistant skills', () => {
  it('assigns personas via right-column browser & 변경 >, serializes per-debater 개별 스킬 ($counterexample) and per-assistant 조수 스킬 ($source-check) separately', async () => {
    const user = userEvent.setup();
    const capturedRequests: CreateDiscussionSessionRequest[] = [];

    const mockClient: DiscussionRoomClient = {
      fetchHarness: vi.fn(() => Promise.resolve(makeHarness())),
      createSession: vi.fn((req: CreateDiscussionSessionRequest) => {
        capturedRequests.push(req);
        return Promise.resolve(makeSession(req));
      }),
      streamSession: vi.fn(() => new Promise<void>(() => undefined)),
      submitIntervention: vi.fn(() => Promise.reject(new Error('unused'))),
      stopSession: vi.fn(() => Promise.reject(new Error('unused'))),
      listPersonas: vi.fn(() => Promise.resolve({ personas: SAMPLE_PERSONAS })),
    };

    render(
      <DiscussionRoom
        active={true}
        discussionClient={mockClient}
        discussionPersonas={SAMPLE_PERSONAS}
      />,
    );

    // 1. Clean 새 토론 구성 header, Moderator collapsed by default, Seat A expanded by default
    expect(await screen.findByRole('heading', { name: '새 토론 구성' })).toBeTruthy();
    expect(screen.getByTestId('discussion-seat-toggle-moderator').getAttribute('aria-expanded')).toBe(
      'false',
    );
    expect(screen.getByTestId('discussion-seat-toggle-a').getAttribute('aria-expanded')).toBe(
      'true',
    );
    expect(screen.getByTestId('discussion-seat-toggle-b').getAttribute('aria-expanded')).toBe(
      'false',
    );

    // 2. Click `변경 >` on Seat A, filter via search in right column, assign `고객 검증가`
    await user.click(screen.getByTestId('discussion-seat-change-persona-a'));
    const searchInput = screen.getByTestId('discussion-persona-search-input');
    await user.type(searchInput, '고객');
    await user.click(screen.getByTestId('discussion-persona-assign-customer-validator'));

    const seatACard = screen.getByTestId('discussion-seat-a');
    expect(seatACard.textContent).toContain('고객 검증가');
    await user.clear(searchInput);

    // 3. Click `불러오기` to switch right column to `토론 구성 팩` tab, then switch back
    await user.click(screen.getByTestId('discussion-load-pack-btn'));
    expect(screen.getByTestId('discussion-triad-persona-startup-triad-pack')).toBeTruthy();
    await user.click(screen.getByTestId('discussion-personas-tab'));

    // 4. Enter `$counterexample` in Seat A's `개별 스킬`, enable 2 assistants (GPT-6 Luna / Medium),
    //    and enter `$source-check` in `조수 스킬`
    await user.type(screen.getByTestId('discussion-seat-skills-a'), '$counterexample');
    const countGroupA = screen.getByTestId('discussion-seat-assistant-count-a');
    await user.click(within(countGroupA).getByRole('button', { name: '2명' }));
    await user.selectOptions(
      screen.getByTestId('discussion-seat-assistant-model-select-a'),
      'gpt-6-luna',
    );
    await user.selectOptions(
      screen.getByTestId('discussion-seat-assistant-effect-select-a'),
      'medium',
    );
    await user.type(screen.getByTestId('discussion-seat-assistant-skills-a'), '$source-check');

    // Verify 3-line assistant helper copy
    const assistantPanel = screen.getByTestId('discussion-seat-assistant-panel-a');
    expect(assistantPanel.textContent).toContain('이 토론자의 조수 2명에 공통 적용');
    expect(assistantPanel.textContent).toContain('출처 확인·반례 조사 · 웹 검색 허용');
    expect(assistantPanel.textContent).toContain('읽기 전용 · 발언권 없음');

    // 5. Submit discussion and assert isolated wire serialization
    await user.type(screen.getByLabelText('공통 목표'), '신규 SaaS 가격 정책 검증');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));

    await waitFor(() => {
      expect(capturedRequests).toHaveLength(1);
    });

    const req = capturedRequests[0];
    expect(req?.models.a.assistantCount).toBe(2);
    expect(req?.models.a.assistant).toEqual({
      id: 'gpt-6-luna',
      label: 'GPT-6 Luna',
      provider: 'codex',
      modelId: 'gpt-6-luna',
      effect: 'medium',
      attachedSkills: ['source-check'],
    });
    expect(req?.models.moderator.assistantCount).toBe(0);
    expect(req?.models.moderator.assistant).toBeNull();

    const seat1 = req?.participants?.find((p) => p.participantId === 'seat-1');
    expect(seat1?.personaId).toBe('customer-validator');
    expect(seat1?.attachedSkills).toEqual(['counterexample']);
    expect(seat1?.assistantCount).toBe(2);
    expect(seat1?.assistant?.attachedSkills).toEqual(['source-check']);
  });

  it('decodes extraDebaters on roleScope="pack", renders 6인 토론 팩 badge, applies all 6 debaters + moderator, and resets to 2 debaters when switching to a 2-debater pack', async () => {
    const user = userEvent.setup();
    const capturedRequests: CreateDiscussionSessionRequest[] = [];

    const decodedSixPack = decodeDiscussionPersonaItem({
      personaId: 'pack-startup-business-full-6-v1',
      displayName: '창업·비즈니스 6인 종합 검증 팩',
      description: '6인 전문가와 중립 중재자가 한 번에 검증합니다.',
      roleScope: 'pack',
      categories: ['창업·비즈니스'],
      instructions: '각 좌석의 전문 관점을 함께 적용한다.',
      seats: {
        a: 'startup-strategist',
        moderator: 'biz-neutral-moderator',
        b: 'customer-validator',
        extraDebaters: [
          'business-finance-operator-v1',
          'business-go-to-market-v1',
          'business-product-operations-v1',
          'business-competitive-strategy-v1',
        ],
      },
      builtIn: false,
      updatedAtMs: 1_796_000_000_000,
    });

    expect(decodedSixPack.seats?.extraDebaters).toEqual([
      'business-finance-operator-v1',
      'business-go-to-market-v1',
      'business-product-operations-v1',
      'business-competitive-strategy-v1',
    ]);

    const sixPackPersonas: readonly DiscussionPersonaItem[] = [
      ...SAMPLE_PERSONAS,
      {
        personaId: 'business-finance-operator-v1',
        displayName: '사업 재무 분석가',
        description: '단위 경제성과 수익성을 검증합니다.',
        roleScope: 'debater',
        categories: ['창업·비즈니스'],
        instructions: '수익성과 비용 구조를 검증한다.',
        seats: null,
        builtIn: false,
        updatedAtMs: 1_796_000_000_000,
      },
      {
        personaId: 'business-go-to-market-v1',
        displayName: '영업·성장 전략가',
        description: '유통과 고객 획득 전략을 검증합니다.',
        roleScope: 'debater',
        categories: ['창업·비즈니스'],
        instructions: 'GTM 전략을 검증한다.',
        seats: null,
        builtIn: false,
        updatedAtMs: 1_796_000_000_000,
      },
      {
        personaId: 'business-product-operations-v1',
        displayName: '제품·운영 설계자',
        description: '운영 확장성과 실행 리스크를 검토합니다.',
        roleScope: 'debater',
        categories: ['창업·비즈니스'],
        instructions: '제품 운영 가능성을 검토한다.',
        seats: null,
        builtIn: false,
        updatedAtMs: 1_796_000_000_000,
      },
      {
        personaId: 'business-competitive-strategy-v1',
        displayName: '경쟁·전략 분석가',
        description: '경쟁 우위와 방어력을 분석합니다.',
        roleScope: 'debater',
        categories: ['창업·비즈니스'],
        instructions: '경쟁 해자를 분석한다.',
        seats: null,
        builtIn: false,
        updatedAtMs: 1_796_000_000_000,
      },
      decodedSixPack,
    ];

    const mockClient: DiscussionRoomClient = {
      fetchHarness: vi.fn(() => Promise.resolve(makeHarness())),
      createSession: vi.fn((req: CreateDiscussionSessionRequest) => {
        capturedRequests.push(req);
        return Promise.resolve(makeSession(req));
      }),
      streamSession: vi.fn(() => new Promise<void>(() => undefined)),
      submitIntervention: vi.fn(() => Promise.reject(new Error('unused'))),
      stopSession: vi.fn(() => Promise.reject(new Error('unused'))),
      listPersonas: vi.fn(() => Promise.resolve({ personas: sixPackPersonas })),
    };

    render(
      <DiscussionRoom
        active={true}
        discussionClient={mockClient}
        discussionPersonas={sixPackPersonas}
      />,
    );

    expect(await screen.findByRole('heading', { name: '새 토론 구성' })).toBeTruthy();

    // Open `토론 구성 팩` tab and verify the 6-debater pack badge & standard 2-debater pack badge
    await user.click(screen.getByTestId('discussion-packs-tab'));
    expect(
      screen.getByTestId('discussion-triad-pack-badge-pack-startup-business-full-6-v1').textContent,
    ).toBe('6인 토론 팩');
    expect(screen.getByTestId('discussion-triad-pack-badge-startup-triad-pack').textContent).toBe(
      '토론 팩',
    );

    // Apply the 6-debater pack -> Moderator + 6 debaters populated with exact personas
    await user.click(screen.getByTestId('discussion-triad-persona-pack-startup-business-full-6-v1'));
    expect(screen.getByTestId('discussion-debater-count').textContent).toBe('6');
    expect(screen.getByTestId('discussion-seat-moderator').textContent).toContain(
      '창업·비즈니스 중립 중재자',
    );
    expect(screen.getByTestId('discussion-seat-a').textContent).toContain('창업 전략가');
    expect(screen.getByTestId('discussion-seat-b').textContent).toContain('고객 검증가');
    expect(screen.getByTestId('discussion-roster-seat-seat-3').textContent).toContain(
      '사업 재무 분석가',
    );
    expect(screen.getByTestId('discussion-roster-seat-seat-4').textContent).toContain(
      '영업·성장 전략가',
    );
    expect(screen.getByTestId('discussion-roster-seat-seat-5').textContent).toContain(
      '제품·운영 설계자',
    );
    expect(screen.getByTestId('discussion-roster-seat-seat-6').textContent).toContain(
      '경쟁·전략 분석가',
    );

    // Switch to the 2-debater triad pack -> cleanly resets back to 2 debaters
    await user.click(screen.getByTestId('discussion-triad-persona-startup-triad-pack'));
    expect(screen.getByTestId('discussion-debater-count').textContent).toBe('2');
    expect(screen.queryByTestId('discussion-roster-seat-seat-3')).toBeNull();
    expect(screen.getByTestId('discussion-seat-a').textContent).toContain('고객 검증가');
    expect(screen.getByTestId('discussion-seat-b').textContent).toContain('창업 전략가');

    // Re-apply 6-debater pack and submit -> participants payload includes moderator + 6 debaters with exact personaIds
    await user.click(screen.getByTestId('discussion-triad-persona-pack-startup-business-full-6-v1'));
    await user.type(screen.getByLabelText('공통 목표'), '신규 B2B SaaS 6인 종합 검증');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));

    await waitFor(() => {
      expect(capturedRequests).toHaveLength(1);
    });
    const participants = capturedRequests[0]?.participants ?? [];
    expect(participants.map((p) => [p.participantId, p.personaId])).toEqual([
      ['seat-1', 'startup-strategist'],
      ['seat-2', 'customer-validator'],
      ['seat-3', 'business-finance-operator-v1'],
      ['seat-4', 'business-go-to-market-v1'],
      ['seat-5', 'business-product-operations-v1'],
      ['seat-6', 'business-competitive-strategy-v1'],
      ['moderator', 'biz-neutral-moderator'],
    ]);
  });
});
