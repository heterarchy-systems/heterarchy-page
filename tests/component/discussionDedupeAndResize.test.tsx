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
import {
  ARENA_DEFAULT_WIDTH,
  ARENA_MAX_WIDTH,
  ARENA_MIN_WIDTH,
  ARENA_WIDTH_MODE_STORAGE_KEY,
  ARENA_WIDTH_STORAGE_KEY,
  DiscussionArenaView,
} from '../../src/renderer/components/center/DiscussionArenaView';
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

    const sidebar = screen.getByRole('complementary', { name: 'Projects and recent threads' });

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
    expect(within(sidebar).getByText('No recent threads')).toBeTruthy();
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
    const sidebar = screen.getByRole('complementary', { name: 'Projects and recent threads' });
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
    const sidebar = screen.getByRole('complementary', { name: 'Projects and recent threads' });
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
      screen.getByRole('complementary', { name: 'Projects and recent threads' }).style.width,
    ).toBe('360px');
  });

  it('renders Participant A, Moderator, and Participant B cleanly and supports Arena width resize and toggle', async () => {
    const user = userEvent.setup();
    const modelA = BENCHMARK_MODELS.find((m) => m.id === 'gemini-4-carbon') ?? DEFAULT_BENCHMARK_MODEL;
    const modelMod = BENCHMARK_MODELS.find((m) => m.id === 'gpt-6.2-sol') ?? DEFAULT_BENCHMARK_MODEL;
    const modelB = BENCHMARK_MODELS.find((m) => m.id === 'gpt-6-astra') ?? DEFAULT_BENCHMARK_MODEL;

    render(
      <DiscussionArenaView
        goal="참가자 A, 중재자, 참가자 B 레이아웃 및 너비 조절 테스트"
        activeWorkspaceName="herterarchy"
        attachedSkillIds={[]}
        models={{ a: modelA, moderator: modelMod, b: modelB }}
        effects={{ a: 'high', moderator: 'extra', b: 'high' }}
        running={true}
        steps={harnessStepsToStepSpecs(makeHarness())}
        activeStep={{
          stepIndex: 0,
          totalSteps: 6,
          round: 1,
          role: 'a',
          shortLabel: 'A 초안',
          title: '참가자 A 초안',
          modelId: modelA.id,
          modelDisplayName: modelA.displayName,
          effect: 'high',
        }}
        liveEvents={[]}
        turns={[]}
        conclusion={undefined}
        result={null}
        unavailableMessage={null}
        requestId="req-arena-1"
        totalElapsedLabel="00:05"
        activeStepElapsedLabel="00:05"
        queuedInterventionCount={0}
        copyMessage=""
        canRun={true}
        onBackToSetup={() => undefined}
        onStopDiscussion={() => undefined}
        onRestartDiscussion={() => undefined}
        onSubmitIntervention={() => undefined}
      />,
    );

    const wingA = screen.getByTestId('discussion-wing-a');
    const mod = screen.getByTestId('discussion-arena-moderator-rostrum');
    const wingB = screen.getByTestId('discussion-wing-b');
    expect(wingA.textContent).toContain(modelA.displayName);
    expect(mod.textContent).toContain('중재자');
    expect(wingB.textContent).toContain(modelB.displayName);
    expect(wingA.className).not.toContain('shrink-0');
    expect(wingB.className).not.toContain('shrink-0');

    const content = screen.getByTestId('discussion-arena-content');
    expect(content.getAttribute('data-width-mode')).toBe('standard');
    expect(content.style.maxWidth).toBe(`${String(ARENA_DEFAULT_WIDTH)}px`);

    // Toggle to Full-Width and back
    const widthToggle = screen.getByTestId('discussion-arena-width-toggle');
    await user.click(widthToggle);
    expect(content.getAttribute('data-width-mode')).toBe('full');
    expect(content.style.maxWidth).toBe('100%');
    expect(window.localStorage.getItem(ARENA_WIDTH_MODE_STORAGE_KEY)).toBe('full');

    await user.click(widthToggle);
    expect(content.getAttribute('data-width-mode')).toBe('standard');
    expect(content.style.maxWidth).toBe(`${String(ARENA_DEFAULT_WIDTH)}px`);

    // Drag right handle to widen & clamp
    const rightHandle = screen.getByTestId('discussion-arena-resize-right');
    fireEvent.pointerDown(rightHandle, { clientX: 500, button: 0, pointerType: 'mouse' });
    fireEvent.pointerMove(window, { clientX: 620 });
    fireEvent.pointerUp(window);
    expect(content.style.maxWidth).toBe('1200px');
    expect(window.localStorage.getItem(ARENA_WIDTH_STORAGE_KEY)).toBe('1200');

    // Clamp to ARENA_MIN_WIDTH on inward drag
    fireEvent.pointerDown(rightHandle, { clientX: 620, button: 0, pointerType: 'mouse' });
    fireEvent.pointerMove(window, { clientX: 100 });
    fireEvent.pointerUp(window);
    expect(content.style.maxWidth).toBe(`${String(ARENA_MIN_WIDTH)}px`);

    // Clamp to ARENA_MAX_WIDTH on outward left-handle drag
    const leftHandle = screen.getByTestId('discussion-arena-resize-left');
    fireEvent.pointerDown(leftHandle, { clientX: 500, button: 0, pointerType: 'mouse' });
    fireEvent.pointerMove(window, { clientX: -500 });
    fireEvent.pointerUp(window);
    expect(content.style.maxWidth).toBe(`${String(ARENA_MAX_WIDTH)}px`);

    // Double-click resets to ARENA_DEFAULT_WIDTH
    fireEvent.doubleClick(rightHandle);
    expect(content.style.maxWidth).toBe(`${String(ARENA_DEFAULT_WIDTH)}px`);
  });

  it('animates Arena width smoothly via WAAPI on toggle and cancels cleanly on drag', async () => {
    const user = userEvent.setup();
    const modelA = BENCHMARK_MODELS.find((m) => m.id === 'gemini-4-carbon') ?? DEFAULT_BENCHMARK_MODEL;
    const modelMod = BENCHMARK_MODELS.find((m) => m.id === 'gpt-6.2-sol') ?? DEFAULT_BENCHMARK_MODEL;
    const modelB = BENCHMARK_MODELS.find((m) => m.id === 'gpt-6-astra') ?? DEFAULT_BENCHMARK_MODEL;

    render(
      <DiscussionArenaView
        goal="표준 너비 / 전체 너비 전환 애니메이션 테스트"
        activeWorkspaceName="herterarchy"
        attachedSkillIds={[]}
        models={{ a: modelA, moderator: modelMod, b: modelB }}
        effects={{ a: 'high', moderator: 'high', b: 'high' }}
        running={false}
        steps={harnessStepsToStepSpecs(makeHarness())}
        activeStep={null}
        liveEvents={[]}
        turns={[]}
        conclusion={undefined}
        result={null}
        unavailableMessage={null}
        requestId="req-arena-anim"
        totalElapsedLabel="00:00"
        activeStepElapsedLabel="00:00"
        queuedInterventionCount={0}
        copyMessage=""
        canRun={true}
        onBackToSetup={() => undefined}
        onStopDiscussion={() => undefined}
        onRestartDiscussion={() => undefined}
        onSubmitIntervention={() => undefined}
      />,
    );

    const content = screen.getByTestId('discussion-arena-content');
    let readCount = 0;
    vi.spyOn(content, 'getBoundingClientRect').mockImplementation(() => {
      readCount += 1;
      const width = content.getAttribute('data-width-mode') === 'full' ? 1360 : ARENA_DEFAULT_WIDTH;
      return {
        width,
        height: 720,
        top: 0,
        left: 0,
        right: width,
        bottom: 720,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      };
    });

    const cancelSpies: Array<ReturnType<typeof vi.fn>> = [];
    const recordedCalls: Array<{
      readonly keyframes: Keyframe[] | PropertyIndexedKeyframes | null;
      readonly options: number | KeyframeAnimationOptions | undefined;
    }> = [];

    Object.defineProperty(content, 'animate', {
      configurable: true,
      writable: true,
      value: (
        keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
        options?: number | KeyframeAnimationOptions,
      ) => {
        const cancel = vi.fn();
        cancelSpies.push(cancel);
        recordedCalls.push({ keyframes, options });
        return {
          cancel,
          onfinish: null,
          oncancel: null,
        } as unknown as Animation;
      },
    });

    const toggleBtn = screen.getByTestId('discussion-arena-width-toggle');
    await user.click(toggleBtn);

    expect(readCount).toBeGreaterThanOrEqual(2);
    expect(recordedCalls).toHaveLength(1);
    expect(recordedCalls[0]?.keyframes).toEqual([
      { maxWidth: '960.0px' },
      { maxWidth: '1360.0px' },
    ]);
    expect(recordedCalls[0]?.options).toEqual({
      duration: 340,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    });

    // Clicking back interrupts the in-flight animation and animates 1360px -> 960px over 280ms
    await user.click(toggleBtn);
    expect(cancelSpies[0]).toHaveBeenCalledTimes(1);
    expect(recordedCalls).toHaveLength(2);
    expect(recordedCalls[1]?.keyframes).toEqual([
      { maxWidth: '1360.0px' },
      { maxWidth: '960.0px' },
    ]);
    expect(recordedCalls[1]?.options).toEqual({
      duration: 280,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    });

    // Grabbing the resize handle cancels any running width animation immediately
    const rightHandle = screen.getByTestId('discussion-arena-resize-right');
    fireEvent.pointerDown(rightHandle, { clientX: 500, button: 0, pointerType: 'mouse' });
    fireEvent.pointerUp(window);
    expect(cancelSpies[1]).toHaveBeenCalledTimes(1);
  });

  it('places Participant A left, Participant B right, and Moderator centered between divider rules', () => {
    const modelA = BENCHMARK_MODELS.find((m) => m.id === 'gemini-4-carbon') ?? DEFAULT_BENCHMARK_MODEL;
    const modelMod = BENCHMARK_MODELS.find((m) => m.id === 'gpt-6.2-sol') ?? DEFAULT_BENCHMARK_MODEL;
    const modelB = BENCHMARK_MODELS.find((m) => m.id === 'gpt-6-astra') ?? DEFAULT_BENCHMARK_MODEL;

    render(
      <DiscussionArenaView
        goal="3레인 대화형 토론 레이아웃 검증"
        activeWorkspaceName="herterarchy"
        attachedSkillIds={[]}
        models={{ a: modelA, moderator: modelMod, b: modelB }}
        effects={{ a: 'high', moderator: 'high', b: 'high' }}
        running={true}
        steps={harnessStepsToStepSpecs(makeHarness())}
        activeStep={{
          stepIndex: 3,
          totalSteps: 6,
          round: 2,
          role: 'b',
          shortLabel: 'B 반론',
          title: '참가자 B 2라운드 반론',
          modelId: modelB.id,
          modelDisplayName: modelB.displayName,
          effect: 'high',
        }}
        liveEvents={[]}
        turns={[
          {
            role: 'a',
            model: modelA.id,
            effect: 'high',
            text: '참가자 A 1라운드 주장 본문입니다.',
            jobId: 'turn-a-1',
            stepIndex: 0,
          },
          {
            role: 'b',
            model: modelB.id,
            effect: 'high',
            text: '참가자 B 1라운드 반론 본문입니다.',
            jobId: 'turn-b-1',
            stepIndex: 1,
          },
          {
            role: 'moderator',
            model: modelMod.id,
            effect: 'high',
            text: '중재자 1라운드 교차 쟁점 정리입니다.',
            jobId: 'turn-mod-1',
            stepIndex: 2,
          },
        ]}
        conclusion={undefined}
        result={null}
        unavailableMessage={null}
        requestId="req-lanes"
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

    const turnA = screen.getByTestId('discussion-turn-a');
    const turnB = screen.getByTestId('discussion-turn-b');
    const turnMod = screen.getByTestId('discussion-moderator-drop-card');
    const activeTurn = screen.getByTestId('discussion-active-turn-card');

    expect(turnA.getAttribute('data-lane')).toBe('left');
    expect(turnA.className).toContain('justify-start');
    expect(turnA.firstElementChild?.className).toContain('mr-auto');

    expect(turnB.getAttribute('data-lane')).toBe('right');
    expect(turnB.className).toContain('justify-end');
    expect(turnB.firstElementChild?.className).toContain('ml-auto');

    expect(turnMod.getAttribute('data-lane')).toBe('center');
    expect(turnMod.innerHTML).toContain('mx-auto');

    expect(activeTurn.getAttribute('data-lane')).toBe('right');
    expect(activeTurn.firstElementChild?.className).toContain('ml-auto');
  });
});
