import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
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
  DiscussionCompactionItem,
  DiscussionHarnessTemplate,
  DiscussionSessionResponse,
  DiscussionSessionSummary,
} from '../../src/renderer/api/types';
import { DiscussionArenaView } from '../../src/renderer/components/center/DiscussionArenaView';
import { resolveDiscussionChromeState } from '../../src/renderer/components/workspace/discussionPaneHelpers';
import { getModelCatalogSnapshot } from '../../src/renderer/config/modelCatalog';
import { RealtimeSyncStore } from '../../src/renderer/stores/realtimeSyncStore';
import { StreamBufferStore } from '../../src/renderer/stores/streamBufferStore';

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

function createStubBridge(): HeterarchyDesktopBridge {
  const appInfo: DesktopAppInfo = {
    appName: 'Heterarchy',
    appVersion: '0.1.0',
    electronVersion: '45.3.4',
    platform: 'darwin',
    gatewayUrl: 'http://127.0.0.1:7979',
    sandboxed: true,
    contextIsolated: true,
    nodeIntegration: false,
  };
  const terminalStatus: TerminalCapabilityStatus = {
    available: false,
    mode: 'status-only',
    defaultShell: '/bin/zsh',
    reason: 'stub',
  };
  return {
    pickDirectory: vi.fn(() => Promise.resolve('/Users/dev/herterarchy')),
    getAppInfo: vi.fn(() => Promise.resolve(appInfo)),
    getTerminalCapability: vi.fn(() => Promise.resolve(terminalStatus)),
    closeWindow: vi.fn(() => Promise.resolve()),
  };
}

function makeHarness(): DiscussionHarnessTemplate {
  return {
    schemaVersion: 1,
    harnessId: 'heterarchy-discussion-arena',
    version: '2.0.0',
    activePresetId: 'standard-debate',
    presets: [
      {
        id: 'standard-debate',
        displayName: '표준 3자 심층 토론',
        description: '기본 3자 심층 토론',
        defaultMaxRounds: 3,
      },
    ],
    defaultMaxRounds: 3,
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
      {
        stepIndex: 0,
        round: 1,
        role: 'a',
        opening: true,
        blindParallel: false,
        convergenceGate: false,
        shortLabel: '1R A',
        title: '참가자 A 1R',
        instruction: '초안',
      },
      {
        stepIndex: 1,
        round: 1,
        role: 'b',
        opening: true,
        blindParallel: false,
        convergenceGate: false,
        shortLabel: '1R B',
        title: '참가자 B 1R',
        instruction: '반론',
      },
      {
        stepIndex: 2,
        round: 2,
        role: 'moderator',
        opening: false,
        blindParallel: false,
        convergenceGate: true,
        shortLabel: '결론',
        title: '중재자 최종 종합',
        instruction: '결론',
      },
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

const MODELS_WIRE = {
  a: {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    provider: 'agy' as const,
    modelId: 'gemini-4-carbon',
    effect: 'high',
  },
  moderator: {
    id: 'gpt-6.2-sol',
    label: 'GPT 6.2 Sol',
    provider: 'codex' as const,
    modelId: 'gpt-6.2-sol',
    effect: 'xhigh',
  },
  b: {
    id: 'gpt-6-astra',
    label: 'GPT 6 Astra',
    provider: 'codex' as const,
    modelId: 'gpt-6-astra',
    effect: 'high',
  },
};

function makeSessionRecord(
  sessionId: string,
  overrides: Partial<DiscussionSessionResponse> = {},
): DiscussionSessionResponse {
  const now = 1_795_000_000_000;
  return {
    sessionId,
    requestId: `req-${sessionId}`,
    title: `토론방 ${sessionId}`,
    goal: `목표 ${sessionId}`,
    presetId: 'standard-debate',
    harnessVersion: '2.0.0',
    status: 'completed',
    workspaceId: null,
    workspaceName: null,
    workspacePath: null,
    models: MODELS_WIRE,
    attachedSkills: [],
    enableWebSearch: true,
    roundCounter: 2,
    maxRounds: 3,
    steps: makeHarness().initialSteps.map((step) => ({
      ...step,
      isSteering: false,
      status: 'completed' as const,
    })),
    activeStep: null,
    activeSteps: [],
    turns: [
      {
        turnSeq: 1,
        role: 'a',
        model: MODELS_WIRE.a.id,
        text: '참가자 A 근거는 [store.ts](src/store.ts#L12) 입니다.',
        reasoningSummary: null,
        jobId: `${sessionId}-job-1`,
        roundIndex: 1,
        stepLabel: '1R A',
        isSteering: false,
        latencyMs: 900,
        events: [],
        createdAtMs: now + 100,
      },
      {
        turnSeq: 2,
        role: 'b',
        model: MODELS_WIRE.b.id,
        text: '참가자 B 반론 근거는 [router.ts](src/router.ts#L45) 입니다.',
        reasoningSummary: null,
        jobId: `${sessionId}-job-2`,
        roundIndex: 1,
        stepLabel: '1R B',
        isSteering: false,
        latencyMs: 800,
        events: [],
        createdAtMs: now + 200,
      },
      {
        turnSeq: 3,
        role: 'moderator',
        model: MODELS_WIRE.moderator.id,
        text: '중재 결론 근거는 [adr.md](docs/adr.md#L1-L10) 입니다.',
        reasoningSummary: null,
        jobId: `${sessionId}-job-3`,
        roundIndex: 2,
        stepLabel: '결론',
        isSteering: false,
        latencyMs: 1100,
        events: [],
        createdAtMs: now + 300,
      },
    ],
    liveEvents: [],
    unavailableMessage: null,
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 1,
    compactions: [],
    startedAtMs: now,
    stepStartedAtMs: null,
    createdAtMs: now,
    updatedAtMs: now + 500,
    ...overrides,
  };
}

function toSummary(session: DiscussionSessionResponse): DiscussionSessionSummary {
  return {
    sessionId: session.sessionId,
    title: session.title,
    goal: session.goal,
    presetId: session.presetId,
    status: session.status,
    workspaceId: session.workspaceId,
    workspaceName: session.workspaceName,
    workspacePath: session.workspacePath,
    models: session.models,
    attachedSkills: session.attachedSkills,
    roundCounter: session.roundCounter,
    maxRounds: session.maxRounds,
    turnCount: session.turns.length,
    unavailableMessage: session.unavailableMessage,
    stoppedByUser: session.stoppedByUser,
    favorite: session.favorite,
    revision: session.revision,
    ...(session.parentSessionId !== undefined ? { parentSessionId: session.parentSessionId } : {}),
    ...(session.forkedFromTurnSeq !== undefined
      ? { forkedFromTurnSeq: session.forkedFromTurnSeq }
      : {}),
    ...(session.branchLabel !== undefined ? { branchLabel: session.branchLabel } : {}),
    startedAtMs: session.startedAtMs,
    stepStartedAtMs: session.stepStartedAtMs,
    createdAtMs: session.createdAtMs,
    updatedAtMs: session.updatedAtMs,
  };
}

describe('Per-role cited sources toggle & Discussion Compaction right sidebar', () => {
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
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('toggles individual participant & moderator cited source groups independently and supports turnSeq scroll targets', async () => {
    const user = userEvent.setup();
    const catalog = getModelCatalogSnapshot();
    const modelA = catalog.modelsById.get('gemini-4-carbon') ?? catalog.defaultModel;
    const modelMod = catalog.modelsById.get('gpt-6.2-sol') ?? catalog.defaultModel;
    const modelB = catalog.modelsById.get('gpt-6-astra') ?? catalog.defaultModel;

    const scrollSpy = vi.fn();
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      value: scrollSpy,
      configurable: true,
      writable: true,
    });

    const turns = [
      {
        turnSeq: 1,
        role: 'a' as const,
        model: modelA.id,
        text: '근거 A: [alpha.ts](src/alpha.ts#L10)',
        jobId: 'j-a',
      },
      {
        turnSeq: 2,
        role: 'b' as const,
        model: modelB.id,
        text: '근거 B: [beta.ts](src/beta.ts#L20)',
        jobId: 'j-b',
      },
      {
        turnSeq: 3,
        role: 'moderator' as const,
        model: modelMod.id,
        text: '중재 결론 근거: [gamma.md](docs/gamma.md#L5)',
        jobId: 'j-mod',
      },
    ];

    const openSourcesSidebarSpy = vi.fn();

    const { rerender } = render(
      <DiscussionArenaView
        sessionId="disc-toggle-1"
        goal="인용 출처 역할별 접기/펼치기 검증"
        activeWorkspaceName="heterarchy-page"
        activeWorkspacePath="/Users/dev/herterarchy"
        attachedSkillIds={[]}
        models={{ a: modelA, moderator: modelMod, b: modelB }}
        effects={{ a: 'high', moderator: 'high', b: 'high' }}
        externalRightTabRequest={{ tab: 'artifacts', nonce: 1 }}
        running={false}
        steps={[]}
        activeStep={null}
        liveEvents={[]}
        turns={turns}
        conclusion={turns[2]}
        result={{ requestId: 'req-toggle', status: 'completed', turns }}
        unavailableMessage={null}
        requestId="req-toggle"
        totalElapsedLabel="00:10"
        activeStepElapsedLabel="00:00"
        queuedInterventionCount={0}
        copyMessage=""
        canRun={true}
        onBackToSetup={() => undefined}
        onStopDiscussion={() => undefined}
        onRestartDiscussion={() => undefined}
        onSubmitIntervention={() => undefined}
        onOpenSourcesSidebar={openSourcesSidebarSpy}
      />,
    );

    expect(screen.getByTestId('discussion-turn-a').getAttribute('data-turn-seq')).toBe('1');
    expect(screen.getByTestId('discussion-turn-b').getAttribute('data-turn-seq')).toBe('2');
    expect(
      screen.getByRole('region', { name: '토론 결론' }).getAttribute('data-turn-seq'),
    ).toBe('3');
    expect(screen.queryByTestId('discussion-sources-section')).toBeNull();
    expect(screen.getByTestId('discussion-sources-sidebar-hint').textContent).toContain(
      '우측 패널(출처·기록)에서 열람할 수 있어요.',
    );
    await user.click(screen.getByTestId('discussion-open-sources-sidebar-button'));
    expect(openSourcesSidebarSpy).toHaveBeenCalledTimes(1);

    const liveSidebar = screen.getByTestId('discussion-live-sidebar');
    const groupA = within(liveSidebar).getByTestId('discussion-pane-source-group-a');
    const groupB = within(liveSidebar).getByTestId('discussion-pane-source-group-b');
    const groupMod = within(liveSidebar).getByTestId('discussion-pane-source-group-moderator');

    const toggleA = within(liveSidebar).getByTestId('discussion-pane-source-group-toggle-a');
    const toggleMod = within(liveSidebar).getByTestId(
      'discussion-pane-source-group-toggle-moderator',
    );

    expect(toggleA.getAttribute('aria-expanded')).toBe('true');
    expect(within(groupA).getByRole('list')).toBeTruthy();

    // Collapse Participant A ONLY: count badge remains, <ul> hides, B & Moderator stay open.
    await user.click(toggleA);
    expect(toggleA.getAttribute('aria-expanded')).toBe('false');
    expect(toggleA.textContent).toContain('펼치기');
    expect(groupA.textContent).toContain('· 1건');
    expect(within(groupA).queryByRole('list')).toBeNull();
    expect(within(groupB).getByRole('list')).toBeTruthy();
    expect(within(groupMod).getByRole('list')).toBeTruthy();

    // Collapse Moderator independently.
    await user.click(toggleMod);
    expect(toggleMod.getAttribute('aria-expanded')).toBe('false');
    expect(within(groupMod).queryByRole('list')).toBeNull();
    expect(within(groupB).getByRole('list')).toBeTruthy();

    // Expand Participant A back.
    await user.click(toggleA);
    expect(toggleA.getAttribute('aria-expanded')).toBe('true');
    expect(within(groupA).getByRole('list')).toBeTruthy();

    // Trigger smooth scroll target for turnSeq = 2.
    scrollSpy.mockClear();
    rerender(
      <DiscussionArenaView
        sessionId="disc-toggle-1"
        goal="인용 출처 역할별 접기/펼치기 검증"
        activeWorkspaceName="heterarchy-page"
        activeWorkspacePath="/Users/dev/herterarchy"
        attachedSkillIds={[]}
        models={{ a: modelA, moderator: modelMod, b: modelB }}
        effects={{ a: 'high', moderator: 'high', b: 'high' }}
        externalRightTabRequest={{ tab: 'artifacts', nonce: 1 }}
        running={false}
        steps={[]}
        activeStep={null}
        liveEvents={[]}
        turns={turns}
        conclusion={turns[2]}
        result={{ requestId: 'req-toggle', status: 'completed', turns }}
        unavailableMessage={null}
        requestId="req-toggle"
        totalElapsedLabel="00:10"
        activeStepElapsedLabel="00:00"
        queuedInterventionCount={0}
        copyMessage=""
        canRun={true}
        scrollTargetRequest={{ turnSeq: 2, nonce: 1 }}
        onBackToSetup={() => undefined}
        onStopDiscussion={() => undefined}
        onRestartDiscussion={() => undefined}
        onSubmitIntervention={() => undefined}
        onOpenSourcesSidebar={openSourcesSidebarSpy}
      />,
    );
    expect(scrollSpy).toHaveBeenCalled();
  });

  it('toggles Compaction right sidebar in Discussion mode, switches per-room state, invokes createDiscussionCompaction, and navigates branches', async () => {
    const user = userEvent.setup();

    const room1Compactions: readonly DiscussionCompactionItem[] = [
      {
        compactionId: 'cmp-r1-1',
        roundIndex: 1,
        upToTurnSeq: 2,
        source: 'auto',
        headline: '1라운드 핵심 논점 자동 요약',
        summaryMarkdown: '- **쟁점**: 캐시 무효화 vs 분산 락',
        promptChars: 32_000,
        promptBytes: 40_960,
        budgetChars: 160_000,
        budgetBytes: 204_800,
        anchoredTurnSeqs: [1],
        omittedTurnSeqs: [],
        createdAtMs: 1_795_000_001_000,
      },
      {
        compactionId: 'cmp-r1-2',
        roundIndex: 2,
        upToTurnSeq: 3,
        source: 'auto',
        headline: '2라운드 최종 합의 압축',
        summaryMarkdown: '## 최종 합의\n하이브리드 캐시 전략 채택',
        promptChars: 64_000,
        promptBytes: 81_920,
        budgetChars: 160_000,
        budgetBytes: 204_800,
        anchoredTurnSeqs: [1, 3],
        omittedTurnSeqs: [2],
        createdAtMs: 1_795_000_002_000,
      },
    ];

    const room2Compactions: readonly DiscussionCompactionItem[] = [
      {
        compactionId: 'cmp-r2-1',
        roundIndex: 1,
        upToTurnSeq: 2,
        source: 'auto',
        headline: 'Room 2 단일 압축 요약',
        summaryMarkdown: 'Room 2 전용 요약 본문입니다.',
        promptChars: 16_000,
        promptBytes: 20_480,
        budgetChars: 160_000,
        budgetBytes: 204_800,
        anchoredTurnSeqs: [1],
        omittedTurnSeqs: [],
        createdAtMs: 1_795_000_003_000,
      },
    ];

    const room1 = makeSessionRecord('disc-room-1', {
      title: '첫번째 아키텍처 토론',
      compactions: room1Compactions,
      adrReceipt: {
        noteId: 'note-r1',
        path: 'ADR/001-hybrid-cache.md',
        contentHash: 'sha256-r1',
        wikilink: '[[001-hybrid-cache]]',
        savedAtMs: 1_795_000_002_500,
      },
    });
    const room1Branch = makeSessionRecord('disc-branch-1a', {
      title: 'Branch 캐시 대안',
      parentSessionId: 'disc-room-1',
      forkedFromTurnSeq: 2,
      branchLabel: '캐시 대안',
      compactions: [
        {
          compactionId: 'cmp-b1-1',
          roundIndex: 1,
          upToTurnSeq: 2,
          source: 'auto',
          headline: '브런치 압축 요약',
          summaryMarkdown: '브런치 전용 대안 비교 요약',
          promptChars: 12_000,
          promptBytes: 14_336,
          budgetChars: 160_000,
          budgetBytes: 204_800,
          anchoredTurnSeqs: [1],
          omittedTurnSeqs: [],
          createdAtMs: 1_795_000_004_000,
        },
      ],
    });
    const room2 = makeSessionRecord('disc-room-2', {
      title: '두번째 보안 모델 토론',
      compactions: room2Compactions,
      turns: [
        {
          turnSeq: 1,
          role: 'a',
          model: MODELS_WIRE.a.id,
          text: 'Room 2 근거 [policy.ts](src/policy.ts#L5)',
          reasoningSummary: null,
          jobId: 'r2-job-1',
          roundIndex: 1,
          stepLabel: '1R A',
          isSteering: false,
          latencyMs: 500,
          events: [],
          createdAtMs: 1_795_000_003_100,
        },
      ],
    });

    const sessionsMap = new Map<string, DiscussionSessionResponse>([
      [room1.sessionId, room1],
      [room1Branch.sessionId, room1Branch],
      [room2.sessionId, room2],
    ]);

    const client = new GatewayClient({
      fetchImpl: () => Promise.resolve(new Response('{}', { status: 404 })),
    });
    vi.spyOn(client, 'healthz').mockResolvedValue({ status: 'alive', requestId: 'hz-1' });
    vi.spyOn(client, 'getDiscussionHarnessTemplate').mockResolvedValue(makeHarness());
    vi.spyOn(client, 'listDiscussionPersonas').mockResolvedValue({ personas: [] });
    vi.spyOn(client, 'listForgeLocations').mockResolvedValue([]);
    vi.spyOn(client, 'listWorkspaceScopes').mockResolvedValue([]);
    vi.spyOn(client, 'fetchConsoleProjects').mockResolvedValue({ projects: [] });
    vi.spyOn(client, 'fetchConsoleItemMetadata').mockResolvedValue({ items: [] });
    vi.spyOn(client, 'listDiscussions').mockResolvedValue({
      sessions: [toSummary(room1), toSummary(room1Branch), toSummary(room2)],
    });
    vi.spyOn(client, 'getDiscussion').mockImplementation((sessionId) => {
      const found = sessionsMap.get(sessionId);
      if (found === undefined) {
        return Promise.reject(new Error('not found'));
      }
      return Promise.resolve(found);
    });
    const createCompactionSpy = vi
      .spyOn(client, 'createDiscussionCompaction')
      .mockImplementation((sessionId, req) => {
        const current = sessionsMap.get(sessionId);
        if (current === undefined) {
          return Promise.reject(new Error('not found'));
        }
        const nextItem: DiscussionCompactionItem = {
          compactionId: 'cmp-mod-new',
          roundIndex: 2,
          upToTurnSeq: 3,
          source: 'moderator',
          headline: `중재자 심층 요약 (${req?.focusNote ?? '전체'})`,
          summaryMarkdown: '## 합의된 핵심 결정\n- 심층 검증 완료',
          promptChars: 65_000,
          promptBytes: 84_000,
          budgetChars: 160_000,
          budgetBytes: 204_800,
          anchoredTurnSeqs: [1, 3],
          omittedTurnSeqs: [],
          createdAtMs: 1_795_000_009_000,
        };
        const updated: DiscussionSessionResponse = {
          ...current,
          compactions: [...(current.compactions ?? []), nextItem],
        };
        sessionsMap.set(sessionId, updated);
        return Promise.resolve(updated);
      });

    const scrollSpy = vi.fn();
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      value: scrollSpy,
      configurable: true,
      writable: true,
    });

    const { container } = render(
      <App
        client={client}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
        desktopBridge={createStubBridge()}
        initialCenterView="discussion"
      />,
    );

    // Wait for sidebar to populate Discussion sessions from Gateway.
    const sidebar = screen.getByRole('complementary', { name: '프로젝트와 최근 스레드' });
    const room1Row = await within(sidebar).findByTestId('sidebar-recent-thread-disc-room-1');
    const room2Row = await within(sidebar).findByTestId('sidebar-recent-thread-disc-room-2');
    const room1Btn = within(room1Row).getByRole('button', { name: /첫번째 아키텍처 토론/ });
    const room2Btn = within(room2Row).getByRole('button', { name: /두번째 보안 모델 토론/ });

    // Before selecting a live session (setup view), neither outer drawer nor top-bar Compaction button is mounted.
    expect(screen.queryByTestId('discussion-right-pane')).toBeNull();
    expect(screen.queryByTestId('header-toggle-workspace-pane')).toBeNull();

    // Select Room 1 -> live Arena integrates the right panel directly without mounting duplicate outer DiscussionRightPane or redundant header Compaction toggle.
    await user.click(room1Btn);
    await screen.findByTestId('discussion-arena-view');
    expect(screen.queryByTestId('discussion-right-pane')).toBeNull();
    expect(screen.queryByTestId('header-toggle-workspace-pane')).toBeNull();

    const liveSidebar = await screen.findByTestId('discussion-live-sidebar');
    const openSourcesBtn = await screen.findByTestId('discussion-open-sources-sidebar-button');
    await user.click(openSourcesBtn);

    expect(screen.queryByTestId('discussion-right-pane')).toBeNull();
    expect(within(liveSidebar).getByTestId('discussion-pane-sources-section')).toBeTruthy();

    // Switch to Compaction tab inside integrated right panel and verify Room 1 compaction cards.
    await user.click(within(liveSidebar).getByTestId('discussion-live-tab-compaction'));
    await waitFor(() => {
      expect(within(liveSidebar).getByTestId('discussion-compaction-card-cmp-r1-1')).toBeTruthy();
      expect(within(liveSidebar).getByTestId('discussion-compaction-card-cmp-r1-2')).toBeTruthy();
      expect(screen.getByTestId('discussion-turn-b').getAttribute('data-turn-seq')).toBe('2');
    });
    expect(within(liveSidebar).getByTestId('discussion-live-compaction-count').textContent).toBe('2');
    expect(within(liveSidebar).getByTestId('discussion-compaction-budget-card').textContent).toContain(
      '80 KiB / 200 KiB (40%)',
    );
    expect(within(liveSidebar).getByTestId('discussion-compaction-budget-card').textContent).not.toContain(
      '실시간 추정',
    );
    expect(within(liveSidebar).getByTestId('discussion-compaction-budget-card').textContent).toContain(
      '#2 생략됨',
    );

    // Collapse individual compaction card and jump to turnSeq -> opens Full-Turn Reader cleanly.
    const card1Toggle = within(liveSidebar).getByTestId('discussion-compaction-toggle-cmp-r1-1');
    await user.click(card1Toggle);
    expect(card1Toggle.getAttribute('aria-expanded')).toBe('false');
    await user.click(card1Toggle);
    expect(card1Toggle.getAttribute('aria-expanded')).toBe('true');

    await user.click(within(liveSidebar).getByTestId('discussion-compaction-jump-cmp-r1-1'));
    expect(screen.getByTestId('discussion-full-turn-reader').getAttribute('data-turn-seq')).toBe(
      '2',
    );
    await user.click(screen.getByTestId('discussion-back-to-feed'));

    // Create Moderator Compaction via integrated right panel form.
    await user.type(
      within(liveSidebar).getByTestId('discussion-compaction-focus-input'),
      '잠금 경합 중심',
    );
    await user.click(within(liveSidebar).getByTestId('discussion-compaction-create-button'));
    await waitFor(() => {
      expect(createCompactionSpy).toHaveBeenCalledTimes(1);
    });
    expect(createCompactionSpy.mock.calls[0]?.[0]).toBe('disc-room-1');
    expect(createCompactionSpy.mock.calls[0]?.[1]).toEqual({
      focusNote: '잠금 경합 중심',
    });
    expect(
      await within(liveSidebar).findByTestId('discussion-compaction-card-cmp-mod-new'),
    ).toBeTruthy();
    expect(
      within(liveSidebar).getByTestId('discussion-compaction-card-cmp-mod-new').textContent,
    ).toContain('중재자 정밀 압축');
    expect(within(liveSidebar).getByTestId('discussion-live-compaction-count').textContent).toBe('3');

    // Switch to Sources & Records tab: verify branch link, ADR receipt, and per-role collapse toggle.
    await user.click(within(liveSidebar).getByTestId('discussion-live-tab-sources'));
    expect(within(liveSidebar).getByTestId('discussion-pane-adr-section').textContent).toContain(
      'ADR/001-hybrid-cache.md',
    );
    const paneToggleA = within(liveSidebar).getByTestId('discussion-pane-source-group-toggle-a');
    expect(paneToggleA.getAttribute('aria-expanded')).toBe('true');
    await user.click(paneToggleA);
    expect(paneToggleA.getAttribute('aria-expanded')).toBe('false');

    // Click child branch item -> navigates to child branch and displays back-to-parent link.
    await user.click(within(liveSidebar).getByTestId('discussion-pane-branch-item-disc-branch-1a'));
    await waitFor(() => {
      expect(within(liveSidebar).getByTestId('discussion-pane-parent-link')).toBeTruthy();
    });

    // Switch to Room 2 in ProjectSidebar -> integrated right panel updates to Room 2's own compactions.
    await user.click(within(liveSidebar).getByTestId('discussion-live-tab-compaction'));
    await user.click(room2Btn);
    await waitFor(() => {
      expect(within(liveSidebar).getByTestId('discussion-compaction-card-cmp-r2-1')).toBeTruthy();
      expect(within(liveSidebar).queryByTestId('discussion-compaction-card-cmp-r1-1')).toBeNull();
    });
    expect(within(liveSidebar).getByTestId('discussion-live-compaction-count').textContent).toBe('1');

    expect(EMOJI_PATTERN.test(container.textContent)).toBe(false);
  });

  it('hides right workspace pane and top-bar toggle in discussion view while preserving them in thread view', () => {
    const setupChrome = resolveDiscussionChromeState({
      centerView: 'discussion',
      workspacePaneOpen: true,
    });
    expect(setupChrome).toEqual({
      workspacePaneOpen: false,
      workspaceToggleLabel: undefined,
      workspaceBadgeCount: undefined,
      hideWorkspaceToggle: true,
    });

    const threadChrome = resolveDiscussionChromeState({
      centerView: 'thread',
      workspacePaneOpen: true,
    });
    expect(threadChrome).toEqual({
      workspacePaneOpen: true,
      workspaceToggleLabel: undefined,
      workspaceBadgeCount: undefined,
      hideWorkspaceToggle: false,
    });
  });

  it('computes compaction budget percentage from UTF-8 bytes with preset byte fallback rather than mixing promptChars with token budgetChars', async () => {
    const user = userEvent.setup();
    const catalog = getModelCatalogSnapshot();
    const modelA = catalog.modelsById.get('gemini-4-carbon') ?? catalog.defaultModel;
    const modelMod = catalog.modelsById.get('gpt-6.2-sol') ?? catalog.defaultModel;
    const modelB = catalog.modelsById.get('gpt-6-astra') ?? catalog.defaultModel;

    // promptChars (120_000) > budgetChars token cap (80_000), while promptBytes (120_000) / deep fallback (600_000) = 20%.
    const compactions: readonly DiscussionCompactionItem[] = [
      {
        compactionId: 'cmp-byte-ratio',
        roundIndex: 1,
        upToTurnSeq: 1,
        source: 'auto',
        headline: '심층 예산 바이트 비율 검증',
        summaryMarkdown: '바이트 기반 비율만 표시',
        promptChars: 120_000,
        promptBytes: 120_000,
        budgetChars: 80_000,
        budgetBytes: 0,
        anchoredTurnSeqs: [1],
        omittedTurnSeqs: [],
        createdAtMs: 1_795_000_001_000,
      },
    ];

    render(
      <DiscussionArenaView
        sessionId="disc-byte-ratio"
        goal="바이트 비율 검증"
        activeWorkspaceName="heterarchy-page"
        attachedSkillIds={[]}
        models={{ a: modelA, moderator: modelMod, b: modelB }}
        effects={{ a: 'high', moderator: 'high', b: 'high' }}
        compactions={compactions}
        contextPreset="deep"
        externalRightTabRequest={{ tab: 'compaction', nonce: 1 }}
        running={false}
        steps={[]}
        activeStep={null}
        liveEvents={[]}
        turns={[]}
        conclusion={undefined}
        result={null}
        unavailableMessage={null}
        requestId="req-byte-ratio"
        totalElapsedLabel="00:05"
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

    const liveSidebar = screen.getByTestId('discussion-live-sidebar');
    await user.click(within(liveSidebar).getByTestId('discussion-live-tab-compaction'));
    const budgetCard = within(liveSidebar).getByTestId('discussion-compaction-budget-card');
    expect(budgetCard.textContent).toContain('(20%)');
    expect(budgetCard.textContent).not.toContain('100%');
    expect(budgetCard.textContent).not.toContain('120,000 / 80,000');
  });
});
