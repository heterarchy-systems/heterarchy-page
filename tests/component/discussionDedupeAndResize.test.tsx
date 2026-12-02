import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  DesktopAppInfo,
  HeterarchyDesktopBridge,
  TerminalCapabilityStatus,
} from '../../src/shared/ipc';
import App from '../../src/renderer/App';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type {
  CreateDiscussionSessionRequest,
  DiscussionHarnessTemplate,
  DiscussionSessionResponse,
} from '../../src/renderer/api/types';
import { DiscussionArenaView } from '../../src/renderer/components/center/DiscussionArenaView';
import { harnessStepsToStepSpecs } from '../../src/renderer/components/center/runDiscussion';
import {
  ProjectSidebar,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_WIDTH_STORAGE_KEY,
} from '../../src/renderer/components/sidebar/ProjectSidebar';
import { BENCHMARK_MODELS, DEFAULT_BENCHMARK_MODEL } from '../../src/renderer/config/modelCatalog';

function createStubBridge(pickedPath: string | null = '/Users/dev/herterarchy'): HeterarchyDesktopBridge {
  const appInfo: DesktopAppInfo = {
    appName: 'Heterarchy',
    appVersion: '0.1.0',
    electronVersion: '45.3.4',
    platform: 'darwin',
    gatewayUrl: 'https://gateway.example.com',
    sandboxed: true,
    contextIsolated: true,
    nodeIntegration: false,
  };
  const terminalStatus: TerminalCapabilityStatus = {
    available: false,
    mode: 'status-only',
    defaultShell: '/bin/zsh',
    reason: 'Status-only capability in Electron sandbox',
  };
  return {
    pickDirectory: vi.fn(() => Promise.resolve(pickedPath)),
    getAppInfo: vi.fn(() => Promise.resolve(appInfo)),
    getTerminalCapability: vi.fn(() => Promise.resolve(terminalStatus)),
    closeWindow: vi.fn(() => Promise.resolve()),
  };
}

function makeHarness(): DiscussionHarnessTemplate {
  return {
    schemaVersion: 1,
    harnessId: 'heterarchy-discussion-arena',
    version: '1.0.0',
    activePresetId: 'standard-debate',
    presets: [
      {
        id: 'standard-debate',
        displayName: '표준 3자 심층 토론',
        description: '기본 3자 심층 토론',
        defaultMaxRounds: 4,
      },
    ],
    defaultMaxRounds: 4,
    system: {
      participantPreamble: '읽기 전용 근거 기반 원칙',
      untrustedTurnsGuard: '신뢰 경계 규약',
      citationHarness: '인용 링크 규약',
      injectedSteeringPrefix: '사용자 중재 반영',
    },
    convergenceGate: {
      concludedTag: 'CONCLUDED',
      continueTag: 'CONTINUE_ROUND',
      gateInstructionTemplate: '현재 {{round}}/{{max_rounds}}',
      finalSynthesisInstruction: '최종 결론 작성',
    },
    initialSteps: [
      { stepIndex: 0, round: 1, role: 'a', opening: true, convergenceGate: false, shortLabel: 'A 초안', title: '참가자 A 초안', instruction: '초안 작성' },
      { stepIndex: 1, round: 1, role: 'b', opening: true, convergenceGate: false, shortLabel: 'B 초안', title: '참가자 B 초안', instruction: '초안 작성' },
      { stepIndex: 2, round: 1, role: 'moderator', opening: false, convergenceGate: false, shortLabel: '중재 1R', title: '중재자 요약', instruction: '요약' },
      { stepIndex: 3, round: 2, role: 'a', opening: false, convergenceGate: false, shortLabel: 'A 반론', title: '참가자 A 재반론', instruction: '반론' },
      { stepIndex: 4, round: 2, role: 'b', opening: false, convergenceGate: false, shortLabel: 'B 반론', title: '참가자 B 재반론', instruction: '반론' },
      { stepIndex: 5, round: 2, role: 'moderator', opening: false, convergenceGate: true, shortLabel: '판정/결론', title: '중재자 결론', instruction: '결론' },
    ],
    adaptiveRoundSteps: [],
    humanFollowupSteps: [],
    injectedSteeringStep: {
      role: 'moderator',
      shortLabel: '스티어링',
      title: '중재자 방향 전환',
      instruction: '방향 전환',
    },
  };
}

function makeSession(
  req: CreateDiscussionSessionRequest,
  sessionId: string,
): DiscussionSessionResponse {
  return {
    sessionId,
    requestId: req.requestId ?? 'req-1',
    title: req.goal,
    goal: req.goal,
    presetId: req.presetId ?? 'standard-debate',
    harnessVersion: '1.0.0',
    status: 'running',
    workspaceId: req.workspaceId,
    workspaceName: req.workspaceName,
    workspacePath: req.workspacePath,
    models: req.models,
    attachedSkills: req.attachedSkills,
    enableWebSearch: req.enableWebSearch,
    roundCounter: 1,
    maxRounds: req.maxRounds ?? 4,
    steps: makeHarness().initialSteps.map((step) => ({
      ...step,
      isSteering: false,
      status: step.stepIndex === 0 ? ('running' as const) : ('pending' as const),
    })),
    activeStep: {
      stepIndex: 0,
      role: 'a',
      model: req.models.a.id,
      label: 'A 초안',
      title: '참가자 A 초안',
      round: 1,
    },
    turns: [],
    liveEvents: [],
    unavailableMessage: null,
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 1,
    startedAtMs: 1_795_000_000_000,
    stepStartedAtMs: 1_795_000_000_000,
    createdAtMs: 1_795_000_000_000,
    updatedAtMs: 1_795_000_000_000,
  };
}

describe('Discussion duplicate reconciliation & horizontal resize', () => {
  beforeEach(() => {
    window.localStorage.clear();
    if (typeof globalThis.ResizeObserver === 'undefined') {
      class StubResizeObserver {
        public observe(): void {}
        public unobserve(): void {}
        public disconnect(): void {}
      }
      Object.defineProperty(globalThis, 'ResizeObserver', {
        value: StubResizeObserver,
        configurable: true,
        writable: true,
      });
    }
    if (typeof Element.prototype.scrollIntoView !== 'function') {
      Object.defineProperty(Element.prototype, 'scrollIntoView', {
        value: () => undefined,
        configurable: true,
        writable: true,
      });
    }
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it('reconciles discussion creation to 1 canonical sidebar item without requestId ghost or Recents duplicate', async () => {
    const user = userEvent.setup();
    const client = new GatewayClient({
      fetchImpl: () => Promise.resolve(new Response('{}', { status: 404 })),
    });

    const pending: {
      request: CreateDiscussionSessionRequest | null;
      resolve: ((session: DiscussionSessionResponse) => void) | null;
    } = { request: null, resolve: null };

    vi.spyOn(client, 'getDiscussionHarnessTemplate').mockResolvedValue(makeHarness());
    vi.spyOn(client, 'listDiscussions').mockResolvedValue({ sessions: [] });
    vi.spyOn(client, 'createDiscussion').mockImplementation((req) => {
      pending.request = req;
      return new Promise<DiscussionSessionResponse>((resolve) => {
        pending.resolve = resolve;
      });
    });
    vi.spyOn(client, 'streamDiscussion').mockImplementation(() => new Promise<void>(() => undefined));
    const getDiscussionSpy = vi.spyOn(client, 'getDiscussion').mockRejectedValue(new Error('not found'));

    render(
      <App
        client={client}
        desktopBridge={createStubBridge()}
        initialCenterView="discussion"
        skipInitialFetch={true}
      />,
    );

    await user.click(screen.getByRole('button', { name: '프로젝트 만들기' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('로컬 폴더 경로'), '/Users/dev/herterarchy');
    await user.click(within(dialog).getByRole('button', { name: '프로젝트 만들기' }));

    const room = screen.getByRole('region', { name: '모델 토론' });
    await user.type(
      within(room).getByLabelText('공통 목표'),
      '우리 헤테라키 프로젝트 개선점 점검해줘',
    );
    await user.click(within(room).getByRole('button', { name: '토론 시작' }));

    const sidebar = screen.getByRole('complementary', { name: '프로젝트와 최근 스레드' });

    // While POST /discussions is still in-flight, no temporary requestId ghost row is published.
    await waitFor(() => {
      expect(pending.request).not.toBeNull();
    });
    expect(
      within(sidebar).queryAllByRole('button', { name: /우리 헤테라키 프로젝트 개선점/ }),
    ).toHaveLength(0);
    expect(getDiscussionSpy).not.toHaveBeenCalled();

    if (pending.request === null || pending.resolve === null) {
      throw new Error('createDiscussion should have been invoked');
    }
    const createdSession = makeSession(pending.request, 'disc-canonical-01');
    pending.resolve(createdSession);

    // Exactly 1 canonical item appears under the project; Recents must NOT duplicate it.
    await waitFor(() => {
      const rows = within(sidebar).getAllByRole('button', {
        name: /우리 헤테라키 프로젝트 개선점/,
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]?.textContent).toContain('진행 중');
    });
    expect(within(sidebar).queryByTestId('sidebar-other-threads')).toBeNull();
    expect(getDiscussionSpy).not.toHaveBeenCalled();
  });

  it('does not leave a requestId ghost error item when createDiscussion rejects', async () => {
    const user = userEvent.setup();
    const client = new GatewayClient({
      fetchImpl: () => Promise.resolve(new Response('{}', { status: 404 })),
    });
    vi.spyOn(client, 'getDiscussionHarnessTemplate').mockResolvedValue(makeHarness());
    vi.spyOn(client, 'listDiscussions').mockResolvedValue({ sessions: [] });
    vi.spyOn(client, 'createDiscussion').mockRejectedValue(new Error('Upstream creation failed'));

    render(
      <App
        client={client}
        desktopBridge={createStubBridge()}
        initialCenterView="discussion"
        skipInitialFetch={true}
      />,
    );

    const room = screen.getByRole('region', { name: '모델 토론' });
    await user.type(within(room).getByLabelText('공통 목표'), '실패 시 유령 항목 금지 테스트');
    await user.click(within(room).getByRole('button', { name: '토론 시작' }));

    expect((await screen.findByRole('alert')).textContent).toContain('Upstream creation failed');
    const sidebar = screen.getByRole('complementary', { name: '프로젝트와 최근 스레드' });
    expect(
      within(sidebar).queryAllByRole('button', { name: /실패 시 유령 항목 금지/ }),
    ).toHaveLength(0);
  });

  it('resizes ProjectSidebar horizontally within bounds, persists in localStorage, resets on double-click, and deduplicates Recents', () => {
    const projectThread = {
      id: 'disc-1',
      workspaceId: 'ws-1',
      goalId: null,
      swarmRunId: null,
      kind: 'discussion' as const,
      status: 'running' as const,
      title: '프로젝트 소속 토론',
      relativeAge: '진행 중',
      unread: false,
      branchName: 'main',
      favorite: true,
    };
    const globalThread = {
      id: 'chat-global-1',
      workspaceId: '',
      goalId: null,
      swarmRunId: null,
      title: '전역 최근 대화',
      relativeAge: 'now',
      unread: false,
      branchName: 'main',
    };

    const renderSidebar = (): ReturnType<typeof render> =>
      render(
        <ProjectSidebar
          open={true}
          projects={[
            {
              workspaceId: 'ws-1',
              locationId: null,
              displayName: 'herterarchy',
              locator: '/Users/dev/herterarchy',
              workspaceRevision: 0,
              locationRevision: 0,
              isLocalDraft: true,
              threads: [projectThread],
            },
          ]}
          expandedWorkspaceIds={['ws-1']}
          activeWorkspaceId="ws-1"
          activeThreadId="disc-1"
          recentThreads={[projectThread, globalThread]}
          gatewayHealth="online"
          onNewChat={() => undefined}
          onOpenCreateProject={() => undefined}
          onToggleWorkspaceExpand={() => undefined}
          onSelectWorkspace={() => undefined}
          onSelectThread={() => undefined}
        />,
      );

    const firstRender = renderSidebar();
    const sidebar = screen.getByRole('complementary', { name: '프로젝트와 최근 스레드' });
    expect(sidebar.style.width).toBe(`${String(SIDEBAR_DEFAULT_WIDTH)}px`);

    // projectThread appears only once (under Projects), never duplicated in Recents.
    expect(within(sidebar).getAllByRole('button', { name: /프로젝트 소속 토론/ })).toHaveLength(1);
    expect(within(sidebar).getAllByRole('button', { name: /전역 최근 대화/ })).toHaveLength(1);

    const handle = screen.getByTestId('sidebar-resize-handle');
    fireEvent.pointerDown(handle, { clientX: SIDEBAR_DEFAULT_WIDTH, button: 0, pointerType: 'mouse' });
    fireEvent.pointerMove(window, { clientX: SIDEBAR_DEFAULT_WIDTH + 120 });
    fireEvent.pointerUp(window);

    expect(sidebar.style.width).toBe('400px');
    expect(handle.getAttribute('aria-valuenow')).toBe('400');
    expect(window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY)).toBe('400');

    // Clamp to maxWidth and minWidth
    fireEvent.pointerDown(handle, { clientX: 400, button: 0, pointerType: 'mouse' });
    fireEvent.pointerMove(window, { clientX: 900 });
    fireEvent.pointerUp(window);
    expect(sidebar.style.width).toBe(`${String(SIDEBAR_MAX_WIDTH)}px`);

    fireEvent.pointerDown(handle, { clientX: SIDEBAR_MAX_WIDTH, button: 0, pointerType: 'mouse' });
    fireEvent.pointerMove(window, { clientX: 50 });
    fireEvent.pointerUp(window);
    expect(sidebar.style.width).toBe(`${String(SIDEBAR_MIN_WIDTH)}px`);

    // Keyboard resize & double-click reset
    handle.focus();
    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    expect(sidebar.style.width).toBe(`${String(SIDEBAR_MIN_WIDTH + 16)}px`);

    fireEvent.doubleClick(handle);
    expect(sidebar.style.width).toBe(`${String(SIDEBAR_DEFAULT_WIDTH)}px`);
    expect(window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY)).toBe(String(SIDEBAR_DEFAULT_WIDTH));

    // Persistence across remount
    firstRender.unmount();
    window.localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, '360');
    renderSidebar();
    expect(
      screen.getByRole('complementary', { name: '프로젝트와 최근 스레드' }).style.width,
    ).toBe('360px');
  });

  it('renders editorial Live Feed (phase stepper, participant cards, focused issue, collapsible prior round, excerpts) and opens inline Full-Turn Reader while keeping header and right sidebar live', async () => {
    const user = userEvent.setup();
    const modelA = BENCHMARK_MODELS.find((m) => m.id === 'gemini-4-carbon') ?? DEFAULT_BENCHMARK_MODEL;
    const modelMod = BENCHMARK_MODELS.find((m) => m.id === 'gpt-6.2-sol') ?? DEFAULT_BENCHMARK_MODEL;
    const modelB = BENCHMARK_MODELS.find((m) => m.id === 'gpt-6-astra') ?? DEFAULT_BENCHMARK_MODEL;

    const longTurnText = [
      '## 매출 계산과 수익성 판단을 구분해야 합니다',
      '',
      '> 유료 고객 50곳이면 월 150만원 매출',
      '',
      '월 3만원에 고객 50곳을 확보하면 월 150만원의 매출이 발생한다는 계산에는 동의합니다. 다만 저는 지금의 출시 제안에서 두 가지 판단이 한꺼번에 이루어지고 있다고 봅니다. 하나는 고객에게 충분히 중요한 문제가 있다는 판단이고, 다른 하나는 그 문제를 해결하면서 지속 가능한 수익을 남길 수 있다는 판단입니다. 현재 제시된 인터뷰와 매출 계산만으로는 두 번째 판단까지 확인했다고 보기 어렵습니다. 초기 설정과 고객 지원 시간, 결제 수수료, 고객 획득 비용까지 함께 측정해야 합니다.',
      '',
      '| 항목 | 판단 상태 |',
      '|---|---|',
      '| 월 3만원 x 50곳 | 월 150만원 매출 계산 맞음 |',
      '| 유료 고객 50곳 확보 | 계약·결제 근거 없음 |',
    ].join('\n');

    render(
      <DiscussionArenaView
        sessionId="disc-editorial-1"
        sessionTitle="소상공인 예약 서비스, 지금 출시할까?"
        sessionStatus="running"
        goal="소상공인 예약 서비스, 지금 출시할까?"
        maxRounds={4}
        activeWorkspaceName="예제 · 가상 토론"
        attachedSkillIds={[]}
        models={{ a: modelA, moderator: modelMod, b: modelB }}
        effects={{ a: 'high', moderator: 'high', b: 'high' }}
        running={true}
        steps={harnessStepsToStepSpecs(makeHarness())}
        activeStep={{
          stepIndex: 4,
          totalSteps: 6,
          round: 2,
          role: 'b',
          participantId: 'seat-2',
          participantDisplayName: '창업 전략가',
          shortLabel: '교차 응답',
          title: '고객 검증가의 Q2에 응답하는 차례',
          modelId: modelB.id,
          modelDisplayName: modelB.displayName,
          effect: 'high',
        }}
        liveEvents={[]}
        turns={[
          {
            turnSeq: 1,
            role: 'a',
            participantId: 'seat-1',
            model: modelA.id,
            effect: 'high',
            text: '1라운드 초기 입장: 고객 불편은 명확하지만 비용 구조 검증이 필요합니다.',
            jobId: 'turn-r1-1',
            stepIndex: 0,
            createdAtMs: 1_795_000_000_000,
          },
          {
            turnSeq: 2,
            role: 'a',
            participantId: 'seat-1',
            model: modelA.id,
            effect: 'high',
            text: longTurnText,
            jobId: 'turn-r2-1',
            stepIndex: 3,
            createdAtMs: 1_795_000_480_000,
          },
        ]}
        multiparty={{
          currentPhase: 'phase_3_cross_review',
          spec: {
            specRevision: 1,
            legacyTriadUpgraded: false,
            protocolId: 'inquiry',
            moderatorSystemPrompt: null,
            participants: [
              {
                participantId: 'moderator',
                displayName: '중재자',
                role: 'moderator',
                provider: 'codex',
                modelId: modelMod.id,
                effect: 'high',
                modelHistory: [],
                personaId: null,
                personaSnapshot: null,
                moderatorSystemPromptId: 'inquiry',
                moderatorSystemPromptSnapshot: null,
                attachedSkills: [],
                referenceScope: null,
                assistantCount: 0,
                assistant: null,
              },
              {
                participantId: 'seat-1',
                displayName: '사업 재무 분석가',
                role: 'debater',
                provider: 'agy',
                modelId: modelA.id,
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
                participantId: 'seat-2',
                displayName: '창업 전략가',
                role: 'debater',
                provider: 'codex',
                modelId: modelB.id,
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
            ],
            referenceScope: null,
            maxConcurrency: 2,
            frozenAtMs: 1_795_000_000_000,
            specSha256: 'sha-editorial',
          },
          issues: [
            {
              issueId: 'iss-1',
              title: '이 가격으로 수익이 나는가?',
              category: 'missing_evidence',
              description: '초기 설정 및 지원 비용 검증',
              status: 'active',
              priority: 1,
              sourceTurnSeqs: [2],
              deferredReason: null,
              currentDraftRevision: null,
            },
            {
              issueId: 'iss-2',
              title: '월 3만원을 지불할 고객이 확인되었는가?',
              category: 'fact_conflict',
              description: '지불 의향 검증',
              status: 'active',
              priority: 2,
              sourceTurnSeqs: [2],
              deferredReason: null,
              currentDraftRevision: null,
            },
          ],
          stepAttributions: [
            {
              stepIndex: 4,
              stepId: 's4',
              participantId: 'seat-2',
              phaseId: 'phase-3',
              phaseKind: 'phase_3_cross_review',
              required: true,
              parallelGroup: null,
              baselineId: null,
              assignedIssueIds: ['iss-2'],
            },
          ],
          phasePlans: [
            {
              planId: 'plan-r2',
              phaseId: 'phase-3',
              cycleIndex: 1,
              baselineId: 'base-1',
              issues: [],
              deferredIssues: [],
              assignments: [
                {
                  issueId: 'iss-2',
                  sourceClaimId: null,
                  sourceTurnSeq: 2,
                  participantId: 'seat-2',
                  required: true,
                  question: '월 3만원을 제시하고 지불 의향을 확인했나요?',
                  parallelizable: false,
                  maxResponseChars: null,
                },
              ],
            },
          ],
        }}
        conclusion={undefined}
        result={null}
        unavailableMessage={null}
        requestId="req-editorial"
        totalElapsedLabel="02:10"
        activeStepElapsedLabel="00:15"
        queuedInterventionCount={0}
        copyMessage=""
        canRun={true}
        onBackToSetup={() => undefined}
        onStopDiscussion={() => undefined}
        onRestartDiscussion={() => undefined}
        onSubmitIntervention={() => undefined}
      />,
    );

    // 1. Persistent header: phase stepper + participant status cards + focused issue banner
    expect(screen.getByTestId('discussion-phase-stepper').textContent).toContain('교차 질문');
    expect(screen.getByTestId('discussion-wing-a').textContent).toContain('사업 재무 분석가');
    expect(screen.getByTestId('discussion-wing-b').textContent).toContain('답변 작성 중');
    expect(screen.getByTestId('discussion-focused-issue-banner').textContent).toContain(
      '지금 다루는 쟁점 · 02',
    );
    expect(screen.getByTestId('discussion-focused-issue-banner').textContent).toContain(
      '월 3만원을 지불할 고객이 확인되었는가?',
    );

    // 2. Prior round 1 is collapsed by default and toggles open cleanly
    const priorToggle = screen.getByTestId('discussion-prior-round-toggle-1');
    expect(priorToggle.textContent).toContain('1라운드 · 앞선 입장 보기');
    expect(priorToggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText(/1라운드 초기 입장/)).toBeNull();
    await user.click(priorToggle);
    expect(priorToggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText(/1라운드 초기 입장/)).toBeTruthy();

    // 3. Long round 2 turn shows concise excerpt preview + right panel summary sections
    const round2Card = screen.getByTestId('discussion-read-full-turn-2').closest('li');
    expect(round2Card?.textContent).toContain('원문 앞부분 · 전체');
    expect(screen.queryByRole('table')).toBeNull();

    const sidebar = screen.getByTestId('discussion-live-sidebar');
    expect(within(sidebar).getByTestId('discussion-live-round-turns').textContent).toContain(
      '사업 재무 분석가',
    );
    expect(within(sidebar).getByTestId('discussion-sidebar-active-speaker').textContent).toContain(
      '창업 전략가 답변 작성 중',
    );
    expect(within(sidebar).getByTestId('discussion-live-issues-section').textContent).toContain(
      '이 가격으로 수익이 나는가?',
    );
    expect(within(sidebar).getByTestId('discussion-live-questions-section').textContent).toContain(
      '월 3만원을 제시하고 지불 의향을 확인했나요?',
    );

    // 4. Clicking '원문 읽기' opens Inline Full-Turn Reader ONLY in left column, highlights turn in right sidebar, and returns on '← 전체 발언 흐름' / Escape
    await user.click(screen.getByTestId('discussion-read-full-turn-2'));
    const reader = screen.getByTestId('discussion-full-turn-reader');
    expect(reader.textContent).toContain('2라운드 · 발언 원문');
    expect(screen.getByTestId('discussion-reader-title').textContent).toContain(
      '매출 계산과 수익성 판단을 구분해야 합니다',
    );
    expect(within(reader).getByRole('table').textContent).toContain('계약·결제 근거 없음');
    // Persistent header & right sidebar stay visible, with turn 2 highlighted in '이번 라운드 발언'
    expect(screen.getByTestId('discussion-phase-stepper')).toBeTruthy();
    expect(
      within(sidebar).getByTestId('discussion-sidebar-turn-2').getAttribute('data-reading'),
    ).toBe('true');

    // Return to Feed via '전체 발언 흐름' button
    await user.click(screen.getByTestId('discussion-back-to-feed'));
    expect(screen.queryByTestId('discussion-full-turn-reader')).toBeNull();
    expect(screen.getByTestId('discussion-focused-issue-banner')).toBeTruthy();

    // Open reader from right panel '원문 보기' on pending question, then exit via Escape
    await user.click(within(sidebar).getByTestId('discussion-question-open-source-plan-r2-seat-2-0'));
    expect(screen.getByTestId('discussion-full-turn-reader')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('discussion-full-turn-reader')).toBeNull();
  });

  it('renders a concise h1 with a collapsed full-goal toggle for a 1000+ char goal and an actionable error card', async () => {
    const user = userEvent.setup();
    const modelA =
      BENCHMARK_MODELS.find((m) => m.id === 'gemini-4-carbon') ?? DEFAULT_BENCHMARK_MODEL;
    const modelMod =
      BENCHMARK_MODELS.find((m) => m.id === 'gpt-6.2-sol') ?? DEFAULT_BENCHMARK_MODEL;
    const modelB =
      BENCHMARK_MODELS.find((m) => m.id === 'gpt-6-astra') ?? DEFAULT_BENCHMARK_MODEL;

    const longBackground = '세부 시장 조사 배경 및 운영 제약 조건 설명입니다. '.repeat(45);
    const longGoal = `## 배경 브리프\n${longBackground}\n토론 주제: **월 3만원 구독 SaaS 가격 정책이 초기 수익성을 만족하는가?**\n추가 검토 사항: ${longBackground}`;
    expect(longGoal.length).toBeGreaterThan(1000);

    const onRestartSpy = vi.fn();
    const onBackToSetupSpy = vi.fn();

    render(
      <DiscussionArenaView
        sessionId={null}
        sessionTitle={undefined}
        sessionStatus="unavailable"
        goal={longGoal}
        maxRounds={3}
        activeWorkspaceName="heterarchy-page"
        attachedSkillIds={[]}
        models={{ a: modelA, moderator: modelMod, b: modelB }}
        effects={{ a: 'high', moderator: 'xhigh', b: 'high' }}
        running={false}
        steps={[]}
        activeStep={null}
        liveEvents={[]}
        turns={[]}
        conclusion={undefined}
        result={null}
        unavailableMessage="Gateway returned 500: Input should be 'phase_1_opening' [type=literal_error]"
        requestId="req-long-goal-err"
        totalElapsedLabel="00:03"
        activeStepElapsedLabel="00:00"
        queuedInterventionCount={0}
        copyMessage=""
        canRun={true}
        onBackToSetup={onBackToSetupSpy}
        onStopDiscussion={() => undefined}
        onRestartDiscussion={onRestartSpy}
        onSubmitIntervention={() => undefined}
      />,
    );

    // 1. The <h1> carries only the clause after '토론 주제:' and never dumps the 1000+ char goal.
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.textContent).toContain('월 3만원 구독 SaaS 가격 정책이 초기 수익성을 만족하는가?');
    expect(heading.textContent).not.toContain('배경 브리프');
    expect(heading.textContent).not.toContain('세부 시장 조사');

    // 2. Full topic brief is collapsed by default behind '주제 원문 보기' and expands cleanly on click.
    const toggleBtn = screen.getByTestId('discussion-toggle-full-goal');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(toggleBtn.textContent).toContain('주제 원문 보기');
    expect(screen.queryByTestId('discussion-full-goal-panel')).toBeNull();

    await user.click(toggleBtn);
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
    const goalPanel = screen.getByTestId('discussion-full-goal-panel');
    expect(goalPanel.textContent).toContain('배경 브리프');
    expect(goalPanel.textContent).toContain('추가 검토 사항');

    // 3. The error card renders the readable diagnostic and working recovery actions.
    const errorCard = screen.getByTestId('discussion-unavailable-error-card');
    expect(errorCard.textContent).toContain('phase_1_opening');
    await user.click(screen.getByTestId('discussion-error-restart-button'));
    expect(onRestartSpy).toHaveBeenCalledTimes(1);
    await user.click(screen.getByTestId('discussion-error-back-to-setup-button'));
    expect(onBackToSetupSpy).toHaveBeenCalledTimes(1);
  });
});
