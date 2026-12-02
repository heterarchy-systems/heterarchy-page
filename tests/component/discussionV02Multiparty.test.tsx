import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  DiscussionHarnessTemplate,
  DiscussionPersonaItem,
  DiscussionSessionResponse,
  ModeratorSystemPromptItem,
} from '../../src/renderer/api/types';
import { defaultDiscussionPersonaAssignmentsStore } from '../../src/renderer/stores/discussionPersonaAssignmentsStore';
import { DiscussionRoom, type DiscussionRoomClient, type DiscussionSessionSnapshot } from '../../src/renderer/components/center/DiscussionRoom';
import { DiscussionRightPane } from '../../src/renderer/components/workspace/DiscussionRightPane';
import { SettingsView } from '../../src/renderer/components/center/SettingsView';
import { DEFAULT_BENCHMARK_MODEL } from '../../src/renderer/config/modelCatalog';

function makeHarness(): DiscussionHarnessTemplate {
  return {
    schemaVersion: 2,
    harnessId: 'v02-multiparty',
    version: '2.0',
    activePresetId: 'inquiry',
    presets: [
      {
        id: 'inquiry',
        displayName: '탐구·설명',
        description: '사실과 가정 분리',
        defaultMaxRounds: 3,
      },
    ],
    defaultMaxRounds: 3,
    system: {
      participantPreamble: '',
      untrustedTurnsGuard: '',
      citationHarness: '',
      injectedSteeringPrefix: '',
    },
    convergenceGate: {
      concludedTag: '[CONCLUDED]',
      continueTag: '[CONTINUE]',
      gateInstructionTemplate: '',
      finalSynthesisInstruction: '',
    },
    initialSteps: [
      {
        stepIndex: 0,
        round: 1,
        role: 'a',
        opening: true,
        blindParallel: true,
        convergenceGate: false,
        shortLabel: 'P1',
        title: '1단계 독립 발제',
        instruction: '독립 발제를 작성하세요.',
      },
    ],
    adaptiveRoundSteps: [],
    humanFollowupSteps: [],
    injectedSteeringStep: {
      role: 'moderator',
      shortLabel: 'STEER',
      title: '중재자 스티어링',
      instruction: '개입 반영',
    },
  };
}

const SAMPLE_PROMPTS: readonly ModeratorSystemPromptItem[] = [
  {
    promptId: 'inquiry',
    displayName: '탐구·설명 규약',
    description: '사실·가정 구분 및 반증 질문 배정',
    protocolKind: 'inquiry',
    instructions: '사실과 가정을 분리한다.',
    builtIn: true,
    sha256: 'aaaa1111bbbb2222',
    updatedAtMs: 1,
  },
  {
    promptId: 'comparison',
    displayName: '대안 비교 규약',
    description: '평가 기준과 대안별 트레이드오프 교차 검증',
    protocolKind: 'comparison',
    instructions: '기준별 장단점을 비교한다.',
    builtIn: true,
    sha256: 'cccc3333dddd4444',
    updatedAtMs: 1,
  },
];

const SAMPLE_PERSONAS: readonly DiscussionPersonaItem[] = [
  {
    personaId: 'macro-economist',
    displayName: '거시경제 분석가',
    description: '금리·물가·유동성 관점',
    roleScope: 'debater',
    categories: ['경제·거시'],
    instructions: '거시 지표로 분석한다.',
    seats: null,
    builtIn: true,
    updatedAtMs: 1,
  },
  {
    personaId: 'geo-strategist',
    displayName: '국제정세 전략가',
    description: '지정학·공급망 관점',
    roleScope: 'debater',
    categories: ['국제정세·정책'],
    instructions: '지정학 리스크를 점검한다.',
    seats: null,
    builtIn: true,
    updatedAtMs: 1,
  },
  {
    personaId: 'neutral-chair',
    displayName: '무사견 중립 의장',
    description: '중립 진행',
    roleScope: 'moderator',
    categories: ['범용·중재'],
    instructions: '편향 없이 쟁점을 정리한다.',
    seats: null,
    builtIn: true,
    updatedAtMs: 1,
  },
];

function makeCompletedMultipartySession(): DiscussionSessionResponse {
  return {
    sessionId: 'disc-mp-1',
    requestId: 'req-mp-1',
    title: '다자 거시 토론',
    goal: '미국 금리 인하 시나리오별 전략 비교',
    presetId: 'comparison',
    harnessVersion: '2.0',
    status: 'partial',
    workspaceId: null,
    workspaceName: null,
    workspacePath: null,
    models: {
      a: { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', provider: 'codex', modelId: 'gpt-6.2-sol', effect: 'high', assistantCount: 0, assistant: null },
      moderator: { id: 'gpt-6.2-astra', label: 'GPT-6.2 Astra', provider: 'codex', modelId: 'gpt-6.2-astra', effect: 'high', assistantCount: 0, assistant: null },
      b: { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', provider: 'codex', modelId: 'gpt-6.2-sol', effect: 'high', assistantCount: 0, assistant: null },
    },
    personas: { a: null, moderator: null, b: null },
    attachedSkills: [],
    enableWebSearch: true,
    roundCounter: 2,
    maxRounds: 3,
    steps: [
      {
        stepIndex: 0,
        round: 1,
        role: 'a',
        opening: true,
        blindParallel: true,
        convergenceGate: false,
        isSteering: false,
        shortLabel: 'P1',
        title: '1단계 독립 발제',
        instruction: '발제',
        status: 'completed',
      },
    ],
    activeStep: null,
    activeSteps: [],
    turns: [
      {
        turnSeq: 1,
        role: 'a',
        model: 'gpt-6.2-sol',
        text: 'seat-1 발제 본문\n```heterarchy-discussion-json\n{"claims":[]}\n```',
        reasoningSummary: null,
        jobId: 'job-1',
        roundIndex: 1,
        stepLabel: 'P1',
        isSteering: false,
        events: [],
        createdAtMs: 1000,
      },
      {
        turnSeq: 2,
        role: 'b',
        model: 'gemini-4-neon',
        text: 'seat-3 발제 본문',
        reasoningSummary: null,
        jobId: 'job-2',
        roundIndex: 1,
        stepLabel: 'P1',
        isSteering: false,
        events: [],
        createdAtMs: 2000,
      },
    ],
    compactions: [],
    liveEvents: [],
    unavailableMessage: null,
    quotaExhaustedRole: null,
    specRevision: 1,
    spec: {
      specRevision: 1,
      legacyTriadUpgraded: false,
      protocolId: 'comparison',
      moderatorSystemPrompt: {
        id: 'comparison',
        displayName: '대안 비교 규약',
        content: '기준별 비교',
        sha256: 'cccc3333dddd4444',
      },
      participants: [
        {
          participantId: 'seat-1',
          displayName: '거시 분석가',
          role: 'debater',
          provider: 'codex',
          modelId: 'gpt-6.2-sol',
          effect: 'high',
          modelHistory: [],
          personaId: 'macro-economist',
          personaSnapshot: null,
          moderatorSystemPromptId: null,
          moderatorSystemPromptSnapshot: null,
          attachedSkills: [],
          referenceScope: null,
          assistantCount: 0,
          assistant: null,
        },
        {
          participantId: 'seat-2',
          displayName: '채권 전략가',
          role: 'debater',
          provider: 'codex',
          modelId: 'gpt-6.2-sol',
          effect: 'high',
          modelHistory: [],
          personaId: null,
          personaSnapshot: null,
          moderatorSystemPromptId: null,
          moderatorSystemPromptSnapshot: null,
          attachedSkills: [],
          referenceScope: null,
          assistantCount: 0,
          assistant: null,
        },
        {
          participantId: 'seat-3',
          displayName: '지정학 전략가',
          role: 'debater',
          provider: 'agy',
          modelId: 'gemini-4-neon',
          effect: 'high',
          modelHistory: [],
          personaId: 'geo-strategist',
          personaSnapshot: null,
          moderatorSystemPromptId: null,
          moderatorSystemPromptSnapshot: null,
          attachedSkills: [],
          referenceScope: null,
          assistantCount: 0,
          assistant: null,
        },
        {
          participantId: 'moderator',
          displayName: '중재자',
          role: 'moderator',
          provider: 'codex',
          modelId: 'gpt-6.2-astra',
          effect: 'high',
          modelHistory: [],
          personaId: 'neutral-chair',
          personaSnapshot: null,
          moderatorSystemPromptId: 'comparison',
          moderatorSystemPromptSnapshot: null,
          attachedSkills: [],
          referenceScope: null,
          assistantCount: 0,
          assistant: null,
        },
      ],
      referenceScope: null,
      maxConcurrency: 2,
      frozenAtMs: 1000,
      specSha256: 'aaaabbbbcccc',
    },
    currentPhase: 'phase_3_5_resolution_draft',
    currentBaseline: {
      baselineId: 'base-1',
      epochNumber: 1,
      phaseId: 'phase-1-opening',
      goalSha256: 'hash',
      appliedInterventionSeqs: [],
      isolatedCwd: true,
      workspacePath: null,
      workspaceHeadDigest: null,
      autoInstructionHashes: [],
      capturedAtMs: 1000,
    },
    budget: {
      debaterCount: 3,
      totalCallLimit: 15,
      closingReserveCalls: 4,
      draftReserveCalls: 1,
      generalPoolLimit: 10,
      generalCallsUsed: 7,
      closingCallsUsed: 0,
      assistantCallsUsed: 0,
      retryCallsUsed: 0,
      formatRepairCallsUsed: 0,
      extraReviewCyclesUsed: 0,
      maxExtraReviewCycles: 1,
      draftPublished: true,
      budgetExhaustedWaiting: false,
      requiredExtraCallsMin: null,
      requiredExtraCallsMax: null,
    },
    issues: [
      {
        issueId: 'iss-1',
        title: '인플레 재반등 여부',
        category: 'causal_model_diff',
        description: '서비스 물가 점착성',
        status: 'active',
        priority: 1,
        sourceTurnSeqs: [1],
        deferredReason: null,
        currentDraftRevision: 2,
      },
      {
        issueId: 'iss-backlog',
        title: '신흥국 환율 전이',
        category: 'assumption_scope_diff',
        description: '후순위 쟁점',
        status: 'backlog',
        priority: 9,
        sourceTurnSeqs: [2],
        deferredReason: '우선순위 대기',
        currentDraftRevision: null,
      },
    ],
    phasePlans: [],
    resolutionDrafts: [
      {
        issueId: 'iss-1',
        revision: 2,
        statement: '분할 채권 진입 및 인플레 헤지',
        conditions: ['근원 CPI 3% 미만'],
        citedTurns: [1],
        unresolvedPoints: ['유가 변동'],
        publishedTurnSeq: 2,
        publishedAtMs: 2500,
      },
    ],
    finalStances: [],
    outcomeAxes: {
      terminationAxis: '호출·시간 예산 도달',
      issueOutcomes: [
        {
          issueId: 'iss-1',
          draftRevision: 2,
          grade: 'moderator_synthesis',
          modifiedFromDraft: true,
          summary: '분할 진입안 (조건 추가)',
          stances: [
            {
              participantId: 'seat-1',
              issueId: 'iss-1',
              draftRevision: 2,
              stance: 'support',
              conditionOrReason: null,
              changedFromOpening: null,
              turnSeq: 1,
            },
            {
              participantId: 'seat-2',
              issueId: 'iss-1',
              draftRevision: 2,
              stance: 'no_response',
              conditionOrReason: null,
              changedFromOpening: null,
              turnSeq: null,
            },
            {
              participantId: 'seat-3',
              issueId: 'iss-1',
              draftRevision: 2,
              stance: 'conditional_support',
              conditionOrReason: '유가 90달러 이하',
              changedFromOpening: null,
              turnSeq: 2,
            },
          ],
          evidenceStatus: 'claim_compared',
        },
      ],
      participationCompleteness: {
        complete: false,
        requiredTotal: 3,
        requiredCompleted: 2,
        missing: [{ participantId: 'seat-2', phaseId: 'phase-4', reason: 'quota_exhausted' }],
      },
      evidenceStatus: 'claim_compared',
      unreviewedIssueIds: ['iss-backlog'],
    },
    pauseReason: '필수 좌석 2곳 응답 실패',
    participantFailures: [
      {
        participantId: 'seat-2',
        stepId: 'step-2',
        phaseId: 'phase-3',
        required: true,
        reasonCode: 'quota_exhausted',
        message: 'seat-2 한도 소진',
        retryable: false,
        quotaExhausted: true,
        failedAtMs: 3000,
      },
      {
        participantId: 'seat-3',
        stepId: 'step-3',
        phaseId: 'phase-3',
        required: true,
        reasonCode: 'timeout',
        message: 'seat-3 타임아웃',
        retryable: true,
        quotaExhausted: false,
        failedAtMs: 3001,
      },
    ],
    turnAttributions: [
      {
        turnSeq: 1,
        participantId: 'seat-1',
        stepId: 's1',
        phaseId: 'phase-1-opening',
        baselineId: 'base-1',
        legacyTriad: false,
        envelopeValid: true,
        proseText: 'seat-1 발제 본문',
        formatRepaired: false,
      },
      {
        turnSeq: 2,
        participantId: 'seat-3',
        stepId: 's2',
        phaseId: 'phase-1-opening',
        baselineId: 'base-1',
        legacyTriad: false,
        envelopeValid: true,
        proseText: 'seat-3 발제 본문',
        formatRepaired: false,
      },
    ],
    stepAttributions: [],
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 4,
    startedAtMs: 1000,
    stepStartedAtMs: null,
    createdAtMs: 1000,
    updatedAtMs: 3001,
  };
}

describe('Discussion v0.2 multi-party UI workflows', () => {
  beforeEach(() => {
    window.localStorage.clear();
    defaultDiscussionPersonaAssignmentsStore.resetAll();
  });

  afterEach(() => {
    cleanup();
  });

  it('supports variable 2..8 debaters (default 3), moderator system prompt, category persona filter, and renders v0.2 arena/pause/outcome/intervention controls', async () => {
    const user = userEvent.setup();
    const session = makeCompletedMultipartySession();
    const createSession = vi.fn<DiscussionRoomClient['createSession']>(() =>
      Promise.resolve(session),
    );
    const createAdrDraft = vi.fn<NonNullable<DiscussionRoomClient['createAdrDraft']>>(() =>
      Promise.resolve({
        sessionId: session.sessionId,
        moderatorModel: 'gpt-6.2-astra',
        title: '금리 인하 전략 결정 기록',
        suggestedPath: 'decisions/rate-cut.md',
        tags: ['macro'],
        markdownBody: '# 결정 기록',
        approvalToken: 'tok-1',
        generatedAtMs: 5000,
      }),
    );
    defaultDiscussionPersonaAssignmentsStore.toggleModeratorSkill('discussion-neutral-moderator');
    const submitIntervention = vi.fn<DiscussionRoomClient['submitIntervention']>(() =>
      Promise.resolve({
        ...session,
        lastInterventionReceipt: {
          requestId: 'intv-2',
          assignedEpoch: 1,
          disposition: 'current_epoch',
          committedAtMs: 4000,
          summaryHeadline: '전제 변경 접수 완료',
          kind: 'premise_override',
          lifecycle: 'accepted',
          expectedBoundary: 'restart_phase_immediately',
        },
      }),
    );
    const resumeSession = vi.fn<NonNullable<DiscussionRoomClient['resumeSession']>>(() =>
      Promise.resolve(session),
    );

    render(
      <DiscussionRoom
        active
        discussionPersonas={SAMPLE_PERSONAS}
        moderatorSystemPrompts={SAMPLE_PROMPTS}
        discussionClient={{
          fetchHarness: vi.fn(() => Promise.resolve(makeHarness())),
          createSession,
          streamSession: vi.fn(() => Promise.resolve()),
          submitIntervention,
          stopSession: vi.fn(() => Promise.resolve(session)),
          resumeSession,
          createAdrDraft,
        }}
        skills={[
          {
            id: 'macro-checklist',
            name: 'macro-checklist',
            description: '공통 거시 체크리스트',
            scope: 'global',
            relativePath: '.agents/skills/macro-checklist/SKILL.md',
          },
        ]}
      />,
    );

    expect((await screen.findByTestId('discussion-debater-count')).textContent).toBe('3');
    expect(screen.getByTestId('discussion-reference-scope-badge').textContent).toContain(
      'isolated cwd',
    );
    expect(screen.getByTestId('discussion-budget-preview-bar').textContent).toContain('권장 15회');

    await user.click(screen.getByTestId('discussion-seat-toggle-moderator'));
    await user.click(screen.getByTestId('discussion-moderator-prompt-comparison'));
    await user.click(screen.getByTestId('discussion-add-debater-btn'));
    expect(screen.getByTestId('discussion-debater-count').textContent).toBe('4');
    expect(screen.getByTestId('discussion-budget-preview-bar').textContent).toContain('권장 18회');

    expect(screen.getByTestId('discussion-setup-moderator-only-skills').textContent).toContain(
      '$discussion-neutral-moderator',
    );
    await user.click(screen.getByTestId('discussion-skill-picker-button'));
    await user.click(screen.getByText('$macro-checklist'));

    await user.click(screen.getByTestId('discussion-seat-toggle-seat-3'));
    await user.selectOptions(
      screen.getByTestId('discussion-roster-seat-persona-seat-3'),
      'geo-strategist',
    );
    await user.type(screen.getByLabelText('공통 목표'), '금리 인하 시나리오별 전략 비교');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));

    await waitFor(() => {
      expect(createSession).toHaveBeenCalledTimes(1);
    });
    const req = createSession.mock.calls[0]?.[0];
    expect(req?.moderatorSystemPromptId).toBe('comparison');
    expect(req?.participants).toHaveLength(5);
    expect(req?.attachedSkills).toEqual(['macro-checklist']);
    expect(req?.attachedSkills).not.toContain('discussion-neutral-moderator');
    expect(
      req?.participants?.find((p) => p.role === 'moderator')?.attachedSkills,
    ).toEqual(['discussion-neutral-moderator']);
    expect(
      req?.participants?.filter((p) => p.role === 'debater').every((d) => d.moderatorSystemPromptId === null),
    ).toBe(true);
    expect(req?.participants?.find((p) => p.role === 'moderator')?.assistantCount).toBe(0);

    // Arena v0.2 progress strip + single timeline filter + multi-seat pause recovery + 4-axis outcome
    expect(await screen.findByTestId('discussion-current-phase-badge')).toBeTruthy();
    expect(screen.getByTestId('discussion-two-pool-budget-badge').textContent).toContain(
      '일반 7/10 · 마감 예약 0/4 잠금',
    );
    expect(screen.getByTestId('discussion-failure-row-seat-2')).toBeTruthy();
    expect(screen.getByTestId('discussion-failure-row-seat-3')).toBeTruthy();
    expect(screen.getByTestId('discussion-outcome-axes-panel')).toBeTruthy();
    expect(screen.getByTestId('discussion-issue-modified-badge-iss-1')).toBeTruthy();
    expect(screen.getByTestId('discussion-general-followup-bar')).toBeTruthy();
    expect(screen.getByTestId('discussion-export-general-brief-btn')).toBeTruthy();
    expect(screen.getByTestId('discussion-open-general-ltm-btn')).toBeTruthy();

    // Participant filter narrows turns without adding columns
    await user.click(screen.getByTestId('discussion-filter-participant-seat-3'));
    expect(screen.getByText('seat-3 발제 본문')).toBeTruthy();
    expect(screen.queryByText('seat-1 발제 본문')).toBeNull();

    // Multi-seat failure model swap resume
    await user.selectOptions(
      screen.getByTestId('discussion-failure-swap-select-seat-2'),
      'gemini-4-neon',
    );
    await user.click(screen.getByTestId('discussion-pause-action-swap'));
    await waitFor(() => {
      expect(resumeSession).toHaveBeenCalledTimes(1);
    });
    expect(resumeSession.mock.calls[0]?.[1]).toMatchObject({
      pauseResolution: 'swap_model_and_resume',
      participantModelSwaps: [{ participantId: 'seat-2', modelId: 'gemini-4-neon' }],
    });

    // Premise override intervention via docked '토론에 개입하기' box
    await user.click(screen.getByTestId('discussion-intervention-mode-toggle'));
    await user.click(screen.getByTestId('discussion-intervention-kind-premise-override'));
    await user.click(screen.getByTestId('discussion-premise-mode-restart'));
    await user.type(screen.getByLabelText('직접 중재 입력'), '물가 상한 전제를 2.5%로 변경하라');
    await user.click(screen.getByRole('button', { name: /개입 후 이어가기/ }));

    await waitFor(() => {
      expect(submitIntervention).toHaveBeenCalledTimes(1);
    });
    expect(submitIntervention.mock.calls[0]?.[4]).toMatchObject({
      kind: 'premise_override',
      premiseOverrideMode: 'restart_phase_immediately',
    });
    const receiptMeta = await screen.findByTestId('discussion-intervention-receipt-meta');
    expect(receiptMeta.textContent).toContain('핵심 전제 변경');
    expect(receiptMeta.textContent).toContain('접수됨');
    expect(receiptMeta.textContent).toContain('즉시 단계 재시작');
  });

  it('surfaces unresolved skill rejection before execution and preserves setup inputs when returning to fix', async () => {
    const user = userEvent.setup();
    const createSession = vi.fn<DiscussionRoomClient['createSession']>(() =>
      Promise.reject(new Error('스킬 "missing-skill" 본문을 해석할 수 없습니다.')),
    );

    render(
      <DiscussionRoom
        active
        discussionPersonas={SAMPLE_PERSONAS}
        moderatorSystemPrompts={SAMPLE_PROMPTS}
        discussionClient={{
          fetchHarness: vi.fn(() => Promise.resolve(makeHarness())),
          createSession,
          streamSession: vi.fn(() => Promise.resolve()),
          submitIntervention: vi.fn(() => Promise.resolve(makeCompletedMultipartySession())),
          stopSession: vi.fn(() => Promise.resolve(makeCompletedMultipartySession())),
        }}
      />,
    );

    await user.type(screen.getByLabelText('공통 목표'), '스킬 미해석 오류 복구 확인');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));

    expect(await screen.findByText(/missing-skill/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '토론 설정' }));
    const goalField = await screen.findByLabelText('공통 목표');
    expect(goalField instanceof HTMLTextAreaElement ? goalField.value : '').toBe(
      '스킬 미해석 오류 복구 확인',
    );
  });

  it('renders right-pane Issues & ResolutionDraft tab with active issues and backlog', async () => {
    const user = userEvent.setup();
    const session = makeCompletedMultipartySession();
    const snapshot: DiscussionSessionSnapshot = {
      sessionId: session.sessionId,
      workspaceId: null,
      workspaceName: null,
      workspacePath: null,
      title: session.title,
      goal: session.goal,
      models: {
        a: DEFAULT_BENCHMARK_MODEL,
        moderator: DEFAULT_BENCHMARK_MODEL,
        b: DEFAULT_BENCHMARK_MODEL,
      },
      effects: { a: 'high', moderator: 'high', b: 'high' },
      attachedSkillIds: [],
      steps: [],
      turns: [],
      status: 'partial',
      result: null,
      unavailableMessage: null,
      roundCounter: 2,
      updatedAtMs: 1000,
      issues: session.issues,
      phasePlans: session.phasePlans,
      resolutionDrafts: session.resolutionDrafts,
    };

    render(
      <DiscussionRightPane
        open
        session={snapshot}
        allSessions={[snapshot]}
        onClose={vi.fn()}
        onSelectSession={vi.fn()}
        onScrollToTurnSeq={vi.fn()}
      />,
    );

    await user.click(screen.getByTestId('discussion-pane-tab-issues'));
    expect(screen.getByTestId('discussion-issue-card-iss-1')).toBeTruthy();
    expect(screen.getByTestId('discussion-resolution-draft-iss-1-rev-2')).toBeTruthy();
    expect(screen.getByTestId('discussion-backlog-issues-section')).toBeTruthy();
  });

  it('supports ModeratorSystemPrompt CRUD and Persona category filtering in SettingsView', async () => {
    const user = userEvent.setup();
    const onUpsertPrompt = vi.fn(() => Promise.resolve());

    render(
      <SettingsView
        gatewayHealth="online"
        daemonLogs={null}
        isLoadingLogs={false}
        logsError={null}
        onRefreshLogs={vi.fn()}
        onRetryGateway={vi.fn()}
        initialSection="personas"
        discussionPersonas={SAMPLE_PERSONAS}
        moderatorSystemPrompts={SAMPLE_PROMPTS}
        onUpsertModeratorSystemPrompt={onUpsertPrompt}
        onDeleteModeratorSystemPrompt={vi.fn(() => Promise.resolve())}
      />,
    );

    await user.click(screen.getByTestId('advanced-moderator-prompts-summary'));
    expect(screen.getByTestId('moderator-system-prompt-manager')).toBeTruthy();
    // Rejects colliding with built-in prompt ID 'inquiry' without calling onUpsertPrompt
    await user.click(screen.getByTestId('moderator-prompt-new-btn'));
    await user.type(screen.getByTestId('moderator-prompt-input-id'), 'inquiry');
    await user.type(screen.getByTestId('moderator-prompt-input-name'), '내장 덮어쓰기 시도');
    await user.type(
      screen.getByTestId('moderator-prompt-input-instructions'),
      '충돌 검증용 본문',
    );
    await user.click(screen.getByTestId('moderator-prompt-save-btn'));
    expect(screen.getByRole('alert').textContent).toContain('inquiry');
    expect(onUpsertPrompt).not.toHaveBeenCalled();

    // Valid custom prompt save succeeds
    await user.clear(screen.getByTestId('moderator-prompt-input-id'));
    await user.type(screen.getByTestId('moderator-prompt-input-id'), 'ic-protocol');
    await user.clear(screen.getByTestId('moderator-prompt-input-name'));
    await user.type(screen.getByTestId('moderator-prompt-input-name'), '투자심의위원회 규약');
    await user.clear(screen.getByTestId('moderator-prompt-input-instructions'));
    await user.type(
      screen.getByTestId('moderator-prompt-input-instructions'),
      '하방 리스크와 반증 조건을 우선 검증한다.',
    );
    await user.click(screen.getByTestId('moderator-prompt-save-btn'));

    await waitFor(() => {
      expect(onUpsertPrompt).toHaveBeenCalledWith({
        promptId: 'ic-protocol',
        displayName: '투자심의위원회 규약',
        description: '',
        protocolKind: 'custom',
        instructions: '하방 리스크와 반증 조건을 우선 검증한다.',
      });
    });

    // Category filter filters persona library items
    await user.selectOptions(screen.getByTestId('persona-category-select'), '경제·거시');
    expect(screen.getByTestId('discussion-persona-item-macro-economist')).toBeTruthy();
    expect(screen.queryByTestId('discussion-persona-item-geo-strategist')).toBeNull();
  });
});
