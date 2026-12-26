import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CreateDiscussionSessionRequest,
  DiscussionHarnessTemplate,
  DiscussionPersonaItem,
  DiscussionSessionResponse,
  ModeratorSystemPromptItem,
  UpsertDiscussionPersonaRequest,
} from '../../src/renderer/api/types';
import { DiscussionArenaView } from '../../src/renderer/components/center/DiscussionArenaView';
import {
  DiscussionRoom,
  type DiscussionRoomClient,
} from '../../src/renderer/components/center/DiscussionRoom';
import type {
  DiscussionEffectsMap,
  DiscussionModelsMap,
} from '../../src/renderer/components/center/discussionRoundtableSeats';
import type { DiscussionActiveStep, DiscussionTurn } from '../../src/renderer/components/center/runDiscussion';
import type { ModelAvailability } from '../../src/renderer/config/modelAvailability';
import { requireLoadedModelCatalog } from '../../src/renderer/config/modelCatalog';
import { DISCUSSION_SEAT_PERSONAS_STORAGE_KEY } from '../../src/renderer/stores/discussionPersonaAssignmentsStore';

beforeEach(() => {
  window.localStorage.removeItem(DISCUSSION_SEAT_PERSONAS_STORAGE_KEY);
});

afterEach(() => {
  window.localStorage.removeItem(DISCUSSION_SEAT_PERSONAS_STORAGE_KEY);
  cleanup();
});

const MODERATOR_PROMPTS: readonly ModeratorSystemPromptItem[] = [
  {
    promptId: 'inquiry',
    displayName: '탐구형 합의',
    description: '근거 비교',
    protocolKind: 'inquiry',
    instructions: '근거를 비교합니다.',
    builtIn: true,
    sha256: 'sha-inquiry',
    updatedAtMs: 100,
  },
];

const ROUNDTABLE_PERSONAS: readonly DiscussionPersonaItem[] = [
  {
    personaId: 'mod-neutral',
    displayName: '중립 아키텍트',
    description: '중립 진행',
    roleScope: 'moderator',
    categories: ['소프트웨어·개발'],
    instructions: '중립 진행',
    seats: null,
    builtIn: true,
    updatedAtMs: 100,
  },
  {
    personaId: 'persona-a',
    displayName: '엔지니어 A',
    description: '구현 관점',
    roleScope: 'debater',
    categories: ['소프트웨어·개발'],
    instructions: '구현 관점',
    seats: null,
    builtIn: true,
    updatedAtMs: 100,
  },
  {
    personaId: 'persona-b',
    displayName: '보안관 B',
    description: '보안 관점',
    roleScope: 'debater',
    categories: ['보안·복구'],
    instructions: '보안 관점',
    seats: null,
    builtIn: true,
    updatedAtMs: 100,
  },
  {
    personaId: 'persona-c',
    displayName: '전략가 C',
    description: '제품 전략',
    roleScope: 'debater',
    categories: ['창업·전략'],
    instructions: '전략 관점',
    seats: null,
    builtIn: true,
    updatedAtMs: 100,
  },
  {
    personaId: 'persona-d',
    displayName: '운영 리드 D',
    description: '운영 안정성',
    roleScope: 'debater',
    categories: ['운영·재무'],
    instructions: '운영 관점',
    seats: null,
    builtIn: true,
    updatedAtMs: 100,
  },
  {
    personaId: 'persona-e',
    displayName: 'UX 리서처 E',
    description: '사용자 경험',
    roleScope: 'debater',
    categories: ['고객·성장'],
    instructions: 'UX 관점',
    seats: null,
    builtIn: true,
    updatedAtMs: 100,
  },
  {
    personaId: 'pack-4-roundtable',
    displayName: '4인 합동 전략 팩',
    description: 'A·B·C + 중재자 순차 1R 팩',
    roleScope: 'pack',
    categories: ['창업·전략'],
    instructions: '4인 합동 전략 검증',
    seats: {
      a: 'persona-a',
      moderator: 'mod-neutral',
      b: 'persona-b',
      c: 'persona-c',
    },
    packDefaults: {
      moderatorPromptId: 'inquiry',
      maxRounds: 5,
      enableWebSearch: true,
      round1Mode: 'sequential',
    },
    seatConfigs: [
      { seat: 'moderator', personaId: 'mod-neutral', attachedSkills: [] },
      { seat: 'a', personaId: 'persona-a', attachedSkills: [], assistantCount: 0 },
      { seat: 'b', personaId: 'persona-b', attachedSkills: [], assistantCount: 0 },
      {
        seat: 'c',
        personaId: 'persona-c',
        attachedSkills: ['$market-check'],
        assistantCount: 1,
        assistantSkills: [],
      },
    ],
    builtIn: false,
    updatedAtMs: 200,
  },
  {
    personaId: 'pack-3-triad',
    displayName: '3인 기본 팩',
    description: '3인 복귀 검증 팩',
    roleScope: 'triad',
    categories: ['소프트웨어·개발'],
    instructions: '3인 검증',
    seats: {
      a: 'persona-a',
      moderator: 'mod-neutral',
      b: 'persona-b',
    },
    builtIn: true,
    updatedAtMs: 150,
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
        displayName: '표준 토론',
        description: '기본 토론',
        defaultMaxRounds: 4,
      },
    ],
    defaultMaxRounds: 4,
    system: {
      participantPreamble: '근거 검증',
      untrustedTurnsGuard: '신뢰 경계',
      citationHarness: '인용 규약',
      injectedSteeringPrefix: '사용자 개입',
    },
    convergenceGate: {
      concludedTag: 'CONCLUDED',
      continueTag: 'CONTINUE_ROUND',
      gateInstructionTemplate: 'round {{round}}/{{max_rounds}}',
      finalSynthesisInstruction: '최종 결론',
    },
    initialSteps: [
      { stepIndex: 0, round: 1, role: 'a', opening: true, convergenceGate: false, shortLabel: 'A', title: 'A 발제', instruction: '발제' },
      { stepIndex: 1, round: 1, role: 'b', opening: true, convergenceGate: false, shortLabel: 'B', title: 'B 발제', instruction: '발제' },
      { stepIndex: 2, round: 1, role: 'moderator', opening: false, convergenceGate: true, shortLabel: '중재', title: '중재', instruction: '중재' },
    ],
    adaptiveRoundSteps: [],
    humanFollowupSteps: [],
    injectedSteeringStep: { role: 'moderator', shortLabel: '스티어링', title: '전환', instruction: '전환' },
  };
}

function makeSessionResponse(req: CreateDiscussionSessionRequest): DiscussionSessionResponse {
  return {
    sessionId: 'disc-rt-ui-1',
    requestId: req.requestId ?? 'req-rt-ui-1',
    title: req.goal,
    goal: req.goal,
    presetId: req.presetId ?? 'standard-debate',
    harnessVersion: '2.0.0',
    status: 'running',
    workspaceId: req.workspaceId,
    workspaceName: req.workspaceName,
    workspacePath: req.workspacePath,
    models: req.models,
    round1Mode: req.round1Mode ?? null,
    attachedSkills: req.attachedSkills,
    enableWebSearch: req.enableWebSearch,
    roundCounter: 1,
    maxRounds: req.maxRounds ?? 4,
    steps: [],
    activeStep: null,
    turns: [],
    liveEvents: [],
    unavailableMessage: null,
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 1,
    startedAtMs: 1_796_000_000_000,
    stepStartedAtMs: null,
    createdAtMs: 1_796_000_000_000,
    updatedAtMs: 1_796_000_000_100,
  };
}

describe('Roundtable 4~6 seat desktop UI workflows', () => {
  it('expands 3 seats to 6 seats, compacts settings on middle seat C removal, toggles round1Mode, and submits active seats only', async () => {
    const user = userEvent.setup();
    const createSession = vi.fn((req: CreateDiscussionSessionRequest) =>
      Promise.resolve(makeSessionResponse(req)),
    );
    const client: DiscussionRoomClient = {
      fetchHarness: vi.fn(() => Promise.resolve(makeHarness())),
      createSession,
      streamSession: vi.fn(() => Promise.resolve()),
      submitIntervention: vi.fn(() => Promise.reject(new Error('unused'))),
      getSession: vi.fn(() => Promise.reject(new Error('unused'))),
      stopSession: vi.fn(() => Promise.resolve(makeSessionResponse(createSession.mock.calls[0]?.[0] ?? {
        requestId: 'req-stop',
        presetId: 'standard-debate',
        workspaceId: null,
        workspaceName: null,
        workspacePath: null,
        goal: 'stop',
        models: {
          a: { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', provider: 'agy', modelId: 'gemini-4-carbon', effect: 'high' },
          moderator: { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', provider: 'codex', modelId: 'gpt-6.2-sol', effect: 'xhigh' },
          b: { id: 'gpt-6-astra', label: 'GPT-6 Astra', provider: 'codex', modelId: 'gpt-6-astra', effect: 'high' },
        },
        attachedSkills: [],
        enableWebSearch: true,
        maxRounds: 4,
      }))),
    };

    render(
      <DiscussionRoom
        active={true}
        discussionClient={client}
        discussionPersonas={ROUNDTABLE_PERSONAS}
        moderatorSystemPrompts={MODERATOR_PROMPTS}
      />,
    );

    expect((await screen.findByTestId('discussion-debater-count')).textContent).toBe('2');
    expect(screen.queryByTestId('discussion-round1-mode-toggle')).toBeNull();

    const addBtn = screen.getByTestId('discussion-add-debater-btn');
    await user.click(addBtn);
    await user.click(addBtn);
    await user.click(addBtn);

    expect(screen.getByTestId('discussion-debater-count').textContent).toBe('5');
    expect(screen.getByTestId('discussion-seat-c')).toBeTruthy();
    expect(screen.getByTestId('discussion-seat-d')).toBeTruthy();
    expect(screen.getByTestId('discussion-seat-e')).toBeTruthy();
    expect(screen.getByTestId('discussion-seat-badge-c').textContent).toBe('C');
    expect(screen.getByTestId('discussion-seat-badge-d').textContent).toBe('D');
    expect(screen.getByTestId('discussion-seat-badge-e').textContent).toBe('E');
    expect((addBtn as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('discussion-round1-mode-toggle')).toBeTruthy();
    expect(
      screen.getByTestId('discussion-round1-mode-parallel').getAttribute('aria-pressed'),
    ).toBe('true');

    // Configure distinct persona, skill, and assistant count on D and E before removing middle seat C
    await user.click(screen.getByTestId('discussion-seat-toggle-d'));
    await user.selectOptions(screen.getByTestId('discussion-roster-seat-persona-seat-4'), 'persona-d');
    const seatDSkills = screen.getByTestId('discussion-seat-skills-d');
    await user.type(seatDSkills, '$ops-check');
    const dAsstGroup = screen.getByTestId('discussion-seat-assistant-count-d');
    await user.click(within(dAsstGroup).getByRole('button', { name: '2명' }));

    await user.click(screen.getByTestId('discussion-seat-toggle-e'));
    await user.selectOptions(screen.getByTestId('discussion-roster-seat-persona-seat-5'), 'persona-e');

    // Switch Round 1 mode to sequential
    await user.click(screen.getByTestId('discussion-round1-mode-sequential'));
    expect(
      screen.getByTestId('discussion-round1-mode-sequential').getAttribute('aria-pressed'),
    ).toBe('true');

    // Remove middle seat C -> D shifts into C, E shifts into D, seat E disappears
    await user.click(screen.getByTestId('discussion-remove-seat-c'));
    expect(screen.getByTestId('discussion-debater-count').textContent).toBe('4');
    expect(screen.queryByTestId('discussion-seat-e')).toBeNull();
    expect(screen.getByTestId('discussion-seat-c').textContent).toContain('참가자 C · 운영 리드 D');
    expect(screen.getByTestId('discussion-seat-d').textContent).toContain('참가자 D · UX 리서처 E');

    await user.type(screen.getByLabelText('공통 목표'), '5인 합동 장애 복구 전략');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));

    await waitFor(() => {
      expect(createSession).toHaveBeenCalledTimes(1);
    });
    const req = createSession.mock.calls[0]?.[0];
    expect(req?.round1Mode).toBe('sequential');
    expect(req?.models.c).toBeDefined();
    expect(req?.models.d).toBeDefined();
    expect(req?.models.e).toBeUndefined();
    expect(req?.models.c?.attachedSkills).toEqual(['ops-check']);
    expect(req?.models.c?.assistantCount).toBe(2);
    expect(req?.personas?.c).toBe('persona-d');
    expect(req?.personas?.d).toBe('persona-e');
    expect(req?.personas?.e).toBeUndefined();
  });

  it('builds a 4~5 seat pack in Pack Builder modal, applies 4-seat pack, captures current 4-seat setup, and shrinks back on 3-seat pack', async () => {
    const user = userEvent.setup();
    const onUpsertPersona = vi.fn<(request: UpsertDiscussionPersonaRequest) => Promise<void>>(() =>
      Promise.resolve(),
    );
    const createSession = vi.fn((req: CreateDiscussionSessionRequest) =>
      Promise.resolve(makeSessionResponse(req)),
    );
    const client: DiscussionRoomClient = {
      fetchHarness: vi.fn(() => Promise.resolve(makeHarness())),
      createSession,
      streamSession: vi.fn(() => Promise.resolve()),
      submitIntervention: vi.fn(() => Promise.reject(new Error('unused'))),
      stopSession: vi.fn(() => Promise.reject(new Error('unused'))),
      getSession: vi.fn(() => Promise.reject(new Error('unused'))),
    };

    render(
      <DiscussionRoom
        active={true}
        discussionClient={client}
        discussionPersonas={ROUNDTABLE_PERSONAS}
        moderatorSystemPrompts={MODERATOR_PROMPTS}
        onUpsertPersona={onUpsertPersona}
      />,
    );

    await screen.findByTestId('discussion-debater-count');
    // Open packs tab and create a 4-seat pack in Pack Builder modal
    await user.click(screen.getByTestId('discussion-load-pack-btn'));
    await user.click(screen.getByTestId('discussion-create-pack-btn'));

    const modal = await screen.findByTestId('discussion-pack-builder-modal');
    expect(within(modal).queryByTestId('discussion-pack-builder-round1-mode')).toBeNull();
    await user.click(within(modal).getByTestId('discussion-pack-builder-add-seat'));
    const round1Select = within(modal).getByTestId('discussion-pack-builder-round1-mode');
    await user.selectOptions(round1Select, 'sequential');
    await user.type(within(modal).getByTestId('discussion-pack-builder-name'), '4인 검증 팩');
    await user.type(within(modal).getByTestId('discussion-pack-builder-description'), '4인 합동 회의 테스트');
    await user.click(within(modal).getByTestId('discussion-pack-builder-save-btn'));

    await waitFor(() => {
      expect(onUpsertPersona).toHaveBeenCalledTimes(1);
    });
    const savedToml = onUpsertPersona.mock.calls[0]?.[0]?.tomlContent ?? '';
    expect(savedToml).toContain('c = "');
    expect(savedToml).toContain('round1_mode = "sequential"');
    expect(savedToml).toContain('seat = "c"');

    // One-click apply 4-seat pack -> expands room to 4 seats and applies round1Mode + seat C
    await user.click(screen.getByTestId('discussion-triad-persona-pack-4-roundtable'));
    expect(screen.getByTestId('discussion-debater-count').textContent).toBe('3');
    expect(screen.getByTestId('discussion-seat-c').textContent).toContain('참가자 C · 전략가 C');
    expect(
      screen.getByTestId('discussion-round1-mode-sequential').getAttribute('aria-pressed'),
    ).toBe('true');

    // Capture current 4-seat setup into Pack Builder modal
    await user.click(screen.getByTestId('discussion-save-current-pack-btn'));
    const capturedModal = await screen.findByTestId('discussion-pack-builder-modal');
    expect(
      within(capturedModal).getByTestId<HTMLSelectElement>('discussion-pack-builder-round1-mode')
        .value,
    ).toBe('sequential');
    expect(within(capturedModal).getByTestId('discussion-pack-builder-remove-seat-c')).toBeTruthy();
    await user.click(within(capturedModal).getByRole('button', { name: '닫기' }));

    // One-click apply 3-seat pack -> shrinks back cleanly to 3 seats (A, B)
    await user.click(screen.getByTestId('discussion-triad-persona-pack-3-triad'));
    expect(screen.getByTestId('discussion-debater-count').textContent).toBe('2');
    expect(screen.queryByTestId('discussion-seat-c')).toBeNull();
    expect(screen.queryByTestId('discussion-round1-mode-toggle')).toBeNull();
  });

  it('renders 5-seat parallel activeSteps, strips [CALL_SEATS] markers, and resumes after swapping quota-exhausted seat C', async () => {
    const user = userEvent.setup();
    const catalog = requireLoadedModelCatalog();
    const modelA = catalog.models[0] ?? catalog.defaultModel;
    const modelMod = catalog.models[1] ?? catalog.defaultModel;
    const modelB = catalog.models[2] ?? catalog.defaultModel;
    const modelC = catalog.models[3] ?? modelA;
    const modelD = catalog.models[4] ?? modelB;
    const models5: DiscussionModelsMap = {
      a: modelA,
      moderator: modelMod,
      b: modelB,
      c: modelC,
      d: modelD,
    };
    const effects5: DiscussionEffectsMap = {
      a: modelA.defaultEffect,
      moderator: modelMod.defaultEffect,
      b: modelB.defaultEffect,
      c: modelC.defaultEffect,
      d: modelD.defaultEffect,
    };
    const parallelActiveSteps: readonly DiscussionActiveStep[] = [
      { stepIndex: 0, totalSteps: 5, round: 1, role: 'a', shortLabel: 'A 발제', title: '참가자 A 발제', modelId: modelA.id, modelDisplayName: modelA.displayName, effect: modelA.defaultEffect },
      { stepIndex: 1, totalSteps: 5, round: 1, role: 'b', shortLabel: 'B 발제', title: '참가자 B 발제', modelId: modelB.id, modelDisplayName: modelB.displayName, effect: modelB.defaultEffect },
      { stepIndex: 2, totalSteps: 5, round: 1, role: 'c', shortLabel: 'C 발제', title: '참가자 C 발제', modelId: modelC.id, modelDisplayName: modelC.displayName, effect: modelC.defaultEffect },
      { stepIndex: 3, totalSteps: 5, round: 1, role: 'd', shortLabel: 'D 발제', title: '참가자 D 발제', modelId: modelD.id, modelDisplayName: modelD.displayName, effect: modelD.defaultEffect },
    ];
    const turnsWithMarkers: readonly DiscussionTurn[] = [
      {
        turnSeq: 1,
        role: 'moderator',
        model: modelMod.id,
        text: '1라운드 쟁점을 요약합니다.\n[CALL_SEATS: A, C, D]\n［CALL_SEATS：B, C］\n[DEBATE_STATUS: CONTINUE_ROUND]',
        jobId: 'job-mod-1',
        roundIndex: 1,
      },
    ];

    const { rerender } = render(
      <DiscussionArenaView
        sessionId="disc-arena-5"
        goal="5인 병렬 토론 검증"
        activeWorkspaceName="demo-repo"
        models={models5}
        effects={effects5}
        running={true}
        canRun={true}
        maxRounds={4}
        steps={[]}
        activeStep={parallelActiveSteps[0] ?? null}
        activeSteps={parallelActiveSteps}
        turns={turnsWithMarkers}
        liveEvents={[]}
        attachedSkillIds={[]}
        queuedInterventionCount={0}
        result={null}
        conclusion={undefined}
        unavailableMessage={null}
        requestId="req-arena-5"
        totalElapsedLabel="00:12"
        activeStepElapsedLabel="00:05"
        copyMessage=""
        onSubmitIntervention={vi.fn()}
        onBackToSetup={vi.fn()}
        onStopDiscussion={vi.fn()}
        onRestartDiscussion={vi.fn()}
      />,
    );

    // All 4 debaters simultaneously speaking in parallel Round 1
    for (const role of ['a', 'b', 'c', 'd'] as const) {
      expect(screen.getByTestId(`discussion-wing-${role}`).getAttribute('data-speaking')).toBe('true');
    }
    expect(screen.getByTestId('discussion-arena-moderator-rostrum')).toBeTruthy();
    const parallelRow = screen.getByTestId('discussion-blind-parallel-active-row');
    expect(parallelRow.children.length).toBe(4);

    // Control markers stripped from rendered turn prose
    expect(screen.getAllByText(/1라운드 쟁점을 요약합니다/).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/CALL_SEATS/)).toBeNull();
    expect(screen.queryByText(/DEBATE_STATUS/)).toBeNull();

    // Seat C quota exhausted -> swap model via auto-swap and resume with updated models.c
    const onResumeDiscussion = vi.fn<
      (models: DiscussionModelsMap, effects: DiscussionEffectsMap) => Promise<void>
    >(() => Promise.resolve());
    const makeAvail = (
      modelId: string,
      group: ModelAvailability['group'],
      usable: boolean,
    ): ModelAvailability => ({
      modelId,
      group,
      status: usable ? 'available' : 'exhausted',
      usable,
      remainingPct: usable ? 80 : 0,
      resetsAtSec: null,
      badgeLabel: usable ? '80%' : '0%',
      resetLabel: null,
      reasonText: usable ? null : 'Claude 한도 소진',
    });
    const availabilityMap = new Map<string, ModelAvailability>([
      [modelA.id, makeAvail(modelA.id, 'gemini', true)],
      [modelMod.id, makeAvail(modelMod.id, 'codex', true)],
      [modelB.id, makeAvail(modelB.id, 'codex', true)],
      [modelC.id, makeAvail(modelC.id, 'claude', false)],
      [modelD.id, makeAvail(modelD.id, 'gemini', true)],
    ]);

    rerender(
      <DiscussionArenaView
        sessionId="disc-arena-5"
        goal="5인 병렬 토론 검증"
        activeWorkspaceName="demo-repo"
        models={models5}
        effects={effects5}
        availabilityMap={availabilityMap}
        running={false}
        canRun={true}
        maxRounds={4}
        steps={[]}
        activeStep={null}
        activeSteps={[]}
        turns={turnsWithMarkers}
        liveEvents={[]}
        attachedSkillIds={[]}
        queuedInterventionCount={0}
        result={null}
        conclusion={undefined}
        unavailableMessage="참가자 C 모델 쿼터 소진"
        sessionStatus="partial"
        quotaExhaustedRole="c"
        onResumeDiscussion={onResumeDiscussion}
        requestId="req-arena-5"
        totalElapsedLabel="00:25"
        activeStepElapsedLabel=""
        copyMessage=""
        onSubmitIntervention={vi.fn()}
        onBackToSetup={vi.fn()}
        onStopDiscussion={vi.fn()}
        onRestartDiscussion={vi.fn()}
      />,
    );

    const recoveryBar = await screen.findByTestId('discussion-resume-recovery-bar');
    expect(within(recoveryBar).getByTestId('discussion-resume-seat-c').textContent).toContain('참가자 C');
    expect(within(recoveryBar).getByTestId('discussion-resume-seat-d')).toBeTruthy();

    await user.click(within(recoveryBar).getByTestId('discussion-resume-auto-swap-button'));
    await user.click(within(recoveryBar).getByTestId('discussion-resume-submit-button'));

    await waitFor(() => {
      expect(onResumeDiscussion).toHaveBeenCalledTimes(1);
    });
    const resumedModels = onResumeDiscussion.mock.calls[0]?.[0];
    expect(resumedModels?.c?.id).toBeDefined();
    expect(resumedModels?.c?.id).not.toBe(modelC.id);
    expect(resumedModels?.d?.id).toBe(modelD.id);
  });
});
