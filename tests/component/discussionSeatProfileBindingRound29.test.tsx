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
import { PersonaManagementWorkbench } from '../../src/renderer/components/center/PersonaManagementWorkbench';
import { buildDerivedPersonaToml } from '../../src/renderer/components/center/personaCategoryHelpers';
import { validatePersonaTomlDraft } from '../../src/renderer/components/center/personaTomlValidator';
import type { AgentProfileView } from '../../src/renderer/components/types/uiModels';
import { defaultDiscussionPersonaAssignmentsStore } from '../../src/renderer/stores/discussionPersonaAssignmentsStore';

beforeEach(() => {
  defaultDiscussionPersonaAssignmentsStore.resetAll();
});

afterEach(() => {
  defaultDiscussionPersonaAssignmentsStore.resetAll();
  cleanup();
});

const SAMPLE_PROFILES: readonly AgentProfileView[] = [
  {
    profileId: 'prof-claude-reviewer',
    stableName: 'claude-reviewer',
    displayName: '시니어 리뷰어 프로파일',
    providerFamily: 'claude',
    cliEngine: 'claude',
    preferredModel: 'claude-opus-5-5',
    preferredReasoning: 'high',
    lifecycleState: 'active',
    baseCapabilities: ['review'],
    revision: 1,
  },
  {
    profileId: 'prof-gemini-strategist',
    stableName: 'gemini-strategist',
    displayName: '제미나이 전략가 프로파일',
    providerFamily: 'agy',
    cliEngine: 'agy',
    preferredModel: 'gemini-4-carbon',
    preferredReasoning: 'high',
    lifecycleState: 'active',
    baseCapabilities: ['plan'],
    revision: 1,
  },
  {
    profileId: 'prof-codex-chair',
    stableName: 'codex-chair',
    displayName: '코덱스 중재 프로파일',
    providerFamily: 'codex',
    cliEngine: 'codex',
    preferredModel: 'gpt-6.2-sol',
    preferredReasoning: 'xhigh',
    lifecycleState: 'active',
    baseCapabilities: ['moderate'],
    revision: 1,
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
    sessionId: 'disc-r29-1',
    requestId: req.requestId ?? 'req-r29-1',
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
    activeStep: null,
    activeSteps: [],
    turns: [],
    liveEvents: [],
    unavailableMessage: null,
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 1,
    startedAtMs: 1_797_000_000_000,
    stepStartedAtMs: null,
    createdAtMs: 1_797_000_000_000,
    updatedAtMs: 1_797_000_000_000,
  };
}

describe('Round 29 Discussion seat profile/direct model selection & Persona default model bindings', () => {
  it('switches Discussion seats between 프로파일에서 선택 and 직접 모델 선택, updates model/effect & profile tag, and auto-applies persona/pack bindings', async () => {
    const user = userEvent.setup();
    const capturedRequests: CreateDiscussionSessionRequest[] = [];

    const founderPersona = decodeDiscussionPersonaItem({
      personaId: 'startup-founder-strategist-v1',
      displayName: '창업 전략가',
      description: '사업 기회와 전략을 검증합니다.',
      roleScope: 'debater',
      categories: ['창업·비즈니스'],
      instructions: '시장과 집중 전략을 검토한다.',
      seats: null,
      defaultProfile: 'gemini-strategist',
      defaultProvider: null,
      defaultModel: null,
      defaultEffect: null,
      builtIn: false,
      updatedAtMs: 1_797_000_000_000,
    });
    const financePersona = decodeDiscussionPersonaItem({
      personaId: 'business-finance-operator-v1',
      displayName: '사업 재무 분석가',
      description: '수익성과 비용 구조를 검증합니다.',
      roleScope: 'debater',
      categories: ['창업·비즈니스'],
      instructions: '단위 경제성을 검증한다.',
      seats: null,
      defaultProvider: 'claude',
      defaultModel: 'claude-opus-5-5',
      defaultEffect: 'max',
      builtIn: false,
      updatedAtMs: 1_797_000_000_000,
    });
    const customerPersona = decodeDiscussionPersonaItem({
      personaId: 'business-customer-discovery-v1',
      displayName: '고객 검증가',
      description: '지불 의사를 검증합니다.',
      roleScope: 'debater',
      categories: ['창업·비즈니스'],
      instructions: '고객 증거를 확인한다.',
      seats: null,
      builtIn: false,
      updatedAtMs: 1_797_000_000_000,
    });
    const chairPersona = decodeDiscussionPersonaItem({
      personaId: 'business-neutral-chair-v1',
      displayName: '비즈니스 중립 중재자',
      description: '중립 진행을 담당합니다.',
      roleScope: 'moderator',
      categories: ['창업·비즈니스'],
      instructions: '중립 진행 원칙을 지킨다.',
      seats: null,
      defaultProfile: 'codex-chair',
      builtIn: false,
      updatedAtMs: 1_797_000_000_000,
    });
    const extraGtm = decodeDiscussionPersonaItem({
      personaId: 'business-go-to-market-v1',
      displayName: '영업·성장 전략가',
      description: '유통 전략을 검토합니다.',
      roleScope: 'debater',
      categories: ['창업·비즈니스'],
      instructions: 'GTM을 검증한다.',
      seats: null,
      defaultProfile: 'claude-reviewer',
      builtIn: false,
      updatedAtMs: 1_797_000_000_000,
    });
    const sixPack = decodeDiscussionPersonaItem({
      personaId: 'pack-startup-bound-v1',
      displayName: '창업 모델 연동 4인 팩',
      description: '프로파일·모델이 연동된 다자 팩',
      roleScope: 'pack',
      categories: ['창업·비즈니스'],
      instructions: '',
      seats: {
        a: 'startup-founder-strategist-v1',
        moderator: 'business-neutral-chair-v1',
        b: 'business-customer-discovery-v1',
        extraDebaters: ['business-finance-operator-v1', 'business-go-to-market-v1'],
      },
      builtIn: false,
      updatedAtMs: 1_797_000_000_000,
    });

    // Verify decoder normalized omitted default fields to null
    expect(customerPersona.defaultProfile).toBeNull();
    expect(customerPersona.defaultModel).toBeNull();
    expect(financePersona.defaultModel).toBe('claude-opus-5-5');
    expect(financePersona.defaultEffect).toBe('max');

    const personas: readonly DiscussionPersonaItem[] = [
      founderPersona,
      financePersona,
      customerPersona,
      chairPersona,
      extraGtm,
      sixPack,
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
      listPersonas: vi.fn(() => Promise.resolve({ personas })),
    };

    render(
      <DiscussionRoom
        active={true}
        profiles={SAMPLE_PROFILES}
        discussionClient={mockClient}
        discussionPersonas={personas}
      />,
    );

    expect(await screen.findByTestId('discussion-seat-a')).toBeTruthy();

    // 1. Persona browser displays crisp default-binding badges
    expect(
      screen.getByTestId('discussion-persona-binding-badge-startup-founder-strategist-v1')
        .textContent,
    ).toContain('프로파일 · 제미나이 전략가 프로파일');
    expect(
      screen.getByTestId('discussion-persona-binding-badge-business-finance-operator-v1')
        .textContent,
    ).toMatch(/Claude Opus 5\.5 · (Max|max)/);

    // 2. Switch Seat 1 (a) to 프로파일에서 선택, select a profile, verify tag & preview, then switch back to 직접 모델 선택 and override effect
    const seatAModeGroup = screen.getByTestId('discussion-seat-model-source-a');
    await user.click(within(seatAModeGroup).getByRole('button', { name: '프로파일에서 선택' }));
    await user.selectOptions(
      screen.getByTestId('discussion-seat-profile-select-a'),
      'prof-claude-reviewer',
    );
    expect(screen.getByTestId('discussion-seat-profile-tag-a').textContent).toContain(
      '프로파일: 시니어 리뷰어 프로파일',
    );
    expect(screen.getByTestId('discussion-seat-profile-preview-a').textContent).toContain(
      'Claude Opus 5.5',
    );

    // Switch back to direct mode & override effect -> clears profile binding tag
    await user.click(within(seatAModeGroup).getByRole('button', { name: '직접 모델 선택' }));
    await user.selectOptions(screen.getByTestId('discussion-seat-effect-select-a'), 'medium');
    expect(screen.queryByTestId('discussion-seat-profile-tag-a')).toBeNull();

    // 3. Expand Moderator seat and select a profile directly
    await user.click(screen.getByTestId('discussion-seat-toggle-moderator'));
    const modModeGroup = screen.getByTestId('discussion-seat-model-source-moderator');
    await user.click(within(modModeGroup).getByRole('button', { name: '프로파일에서 선택' }));
    await user.selectOptions(
      screen.getByTestId('discussion-seat-profile-select-moderator'),
      'prof-codex-chair',
    );
    expect(screen.getByTestId('discussion-seat-profile-tag-moderator').textContent).toContain(
      '프로파일: 코덱스 중재 프로파일',
    );

    // 4. Apply pack with bound personas -> auto-applies defaultProfile & defaultModel/defaultEffect across core + extra seats
    await user.click(screen.getByTestId('discussion-packs-tab'));
    await user.click(screen.getByTestId('discussion-triad-persona-pack-startup-bound-v1'));

    expect(screen.getByTestId('discussion-seat-profile-tag-a').textContent).toContain(
      '프로파일: 제미나이 전략가 프로파일',
    );
    expect(screen.getByTestId('discussion-seat-profile-tag-moderator').textContent).toContain(
      '프로파일: 코덱스 중재 프로파일',
    );
    expect(screen.getByTestId('discussion-roster-seat-seat-3').textContent).toContain(
      'Claude Opus 5.5',
    );
    expect(screen.getByTestId('discussion-seat-profile-tag-seat-4').textContent).toContain(
      '프로파일: 시니어 리뷰어 프로파일',
    );

    // Submit and verify resolved model/effect values are sent cleanly on the wire
    await user.type(screen.getByLabelText('공통 목표'), '프로파일 기반 토론 실행 검증');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));
    await waitFor(() => {
      expect(capturedRequests).toHaveLength(1);
    });
    const req = capturedRequests[0];
    expect(req?.models.a.id).toBe('gemini-4-carbon');
    expect(req?.models.moderator.id).toBe('gpt-6.2-sol');
    expect(req?.models.moderator.effect).toBe('xhigh');
    const seat3 = req?.participants?.find((p) => p.participantId === 'seat-3');
    expect(seat3?.modelId).toBe('claude-opus-5-5');
    expect(seat3?.effect).toBe('max');
    const seat4 = req?.participants?.find((p) => p.participantId === 'seat-4');
    expect(seat4?.modelId).toBe('claude-opus-5-5');
    expect(seat4?.effect).toBe('high');
  });

  it('syncs default_profile and default_model/default_effect visually in PersonaManagementWorkbench and validates fail-closed rules', async () => {
    const user = userEvent.setup();
    const upsertSpy = vi.fn(() => Promise.resolve());

    render(
      <PersonaManagementWorkbench
        personas={[]}
        profiles={SAMPLE_PROFILES}
        onUpsert={upsertSpy}
        onDelete={undefined}
        onRefresh={undefined}
      />,
    );

    // Load example draft and bind a profile via the visual control
    await user.click(screen.getByTestId('fill-persona-toml-example-btn'));
    await user.click(screen.getByTestId('persona-binding-mode-profile'));
    await user.selectOptions(
      screen.getByTestId('persona-default-profile-select'),
      'gemini-strategist',
    );

    const textarea = screen.getByTestId('persona-toml-textarea');
    if (!(textarea instanceof HTMLTextAreaElement)) {
      throw new Error('Expected persona-toml-textarea to be HTMLTextAreaElement');
    }
    const profileDraft = textarea.value;
    expect(profileDraft).toContain('default_profile = "gemini-strategist"');
    expect(profileDraft).not.toContain('default_model =');

    await user.click(screen.getByTestId('verify-persona-toml-btn'));
    expect(screen.getByTestId('persona-validation-preview').textContent).toContain(
      'gemini-strategist',
    );

    // Switch to direct model binding -> removes default_profile and writes default_provider/default_model/default_effect
    await user.click(screen.getByTestId('persona-binding-mode-model'));
    await user.selectOptions(screen.getByTestId('persona-default-model-select'), 'claude-opus-5-5');
    await user.selectOptions(screen.getByTestId('persona-default-effect-select'), 'max');

    const modelDraft = textarea.value;
    expect(modelDraft).not.toContain('default_profile =');
    expect(modelDraft).toContain('default_provider = "claude"');
    expect(modelDraft).toContain('default_model = "claude-opus-5-5"');
    expect(modelDraft).toContain('default_effect = "max"');

    await user.click(screen.getByTestId('verify-persona-toml-btn'));
    expect(screen.getByTestId('persona-validation-preview').textContent).toContain(
      'Claude Opus 5.5',
    );

    // Fail-closed validation checks matching backend contract
    const conflictResult = validatePersonaTomlDraft(
      'schema_version = 1\nid = "conflict-1"\ndisplay_name = "충돌"\ndescription = "테스트"\nrole_scope = "debater"\ndefault_profile = "gemini-strategist"\ndefault_model = "claude-opus-5-5"\ninstructions = """\n테스트\n"""',
      [],
    );
    expect(conflictResult.ok).toBe(false);
    if (!conflictResult.ok) {
      expect(conflictResult.error.key).toBe('discussionSetup.toml.bindingConflict');
    }

    const orphanResult = validatePersonaTomlDraft(
      'schema_version = 1\nid = "orphan-1"\ndisplay_name = "고아"\ndescription = "테스트"\nrole_scope = "debater"\ndefault_effect = "high"\ninstructions = """\n테스트\n"""',
      [],
    );
    expect(orphanResult.ok).toBe(false);
    if (!orphanResult.ok) {
      expect(orphanResult.error.key).toBe('discussionSetup.toml.bindingOrphanMeta');
    }

    const retiredResult = validatePersonaTomlDraft(
      'schema_version = 1\nid = "retired-1"\ndisplay_name = "구형"\ndescription = "테스트"\nrole_scope = "debater"\ndefault_model = "gpt-5.6-sol"\ninstructions = """\n테스트\n"""',
      [],
    );
    expect(retiredResult.ok).toBe(false);
    if (!retiredResult.ok) {
      expect(retiredResult.error.key).toBe('discussionSetup.toml.bindingRetiredModel');
    }

    // Derived TOML preserves default model binding
    const derived = buildDerivedPersonaToml({
      personaId: 'derived-src',
      displayName: '재무 분석가',
      description: '수익성 검증',
      roleScope: 'debater',
      categories: ['창업·비즈니스'],
      instructions: '검토한다.',
      seats: null,
      defaultProvider: 'claude',
      defaultModel: 'claude-opus-5-5',
      defaultEffect: 'max',
      builtIn: false,
      updatedAtMs: 1,
    });
    expect(derived.toml).toContain('default_provider = "claude"');
    expect(derived.toml).toContain('default_model = "claude-opus-5-5"');
    expect(derived.toml).toContain('default_effect = "max"');

    // Derived pack TOML keeps seat profile bindings when the live profiles are supplied
    const derivedPack = buildDerivedPersonaToml(
      {
        personaId: 'bound-pack',
        displayName: '프로파일 결합 팩',
        description: '좌석 프로파일 유지',
        roleScope: 'pack',
        categories: ['창업·비즈니스'],
        instructions: '검토한다.',
        seats: { moderator: 'mod-x', a: 'deb-a', b: 'deb-b' },
        seatConfigs: [{ seat: 'a', personaId: 'deb-a', profileId: 'prof-claude-reviewer' }],
        builtIn: false,
        updatedAtMs: 1,
      },
      { catalog: [], profiles: SAMPLE_PROFILES },
    );
    expect(derivedPack.toml).toContain('profile_id = "prof-claude-reviewer"');
  });
});
