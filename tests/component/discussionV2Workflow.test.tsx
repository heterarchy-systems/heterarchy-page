import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, useState, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DesktopAppInfo, HeterarchyDesktopBridge, TerminalCapabilityStatus } from '../../src/shared/ipc';
import App from '../../src/renderer/App';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type {
  CreateDiscussionSessionRequest,
  DiscussionAdrDraftResponse,
  DiscussionHarnessTemplate,
  DiscussionPersonaItem,
  DiscussionPlanHandoffResponse,
  DiscussionSessionResponse,
  DiscussionStreamFrame,
} from '../../src/renderer/api/types';
import {
  DiscussionRoom,
  type DiscussionPlannedExecutionPayload,
  type DiscussionRoomClient,
  type DiscussionRoomHandle,
  type DiscussionSessionSnapshot,
} from '../../src/renderer/components/center/DiscussionRoom';
import { triggerDesktopNotification } from '../../src/renderer/api/desktopNotifications';
import {
  defaultNotificationCenterStore,
  NOTIFICATION_HISTORY_STORAGE_KEY,
  NOTIFICATION_RETENTION_MS,
} from '../../src/renderer/stores/notificationCenterStore';
import { DiscussionRightPane } from '../../src/renderer/components/workspace/DiscussionRightPane';
import { BENCHMARK_MODELS, DEFAULT_BENCHMARK_MODEL } from '../../src/renderer/config/modelCatalog';
import { RealtimeSyncStore } from '../../src/renderer/stores/realtimeSyncStore';
import { StreamBufferStore } from '../../src/renderer/stores/streamBufferStore';

function setDesktopBridgeStub(bridge: HeterarchyDesktopBridge | undefined): void {
  Object.defineProperty(window, 'heterarchyDesktop', {
    configurable: true,
    value: bridge,
  });
}

function makeStubBridge(
  sendNotificationSpy?: (input: { readonly title: string; readonly body: string }) => void,
): HeterarchyDesktopBridge {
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
    pickDirectory: vi.fn(() => Promise.resolve('/Users/dev/demo-repo')),
    getAppInfo: vi.fn(() => Promise.resolve(appInfo)),
    getTerminalCapability: vi.fn(() => Promise.resolve(terminalStatus)),
    closeWindow: vi.fn(() => Promise.resolve()),
    ...(sendNotificationSpy !== undefined
      ? {
          sendNotification: (input: { readonly title: string; readonly body: string }) => {
            sendNotificationSpy(input);
            return Promise.resolve(true);
          },
        }
      : {}),
  };
}

function makeHarness(presetId = 'standard-debate'): DiscussionHarnessTemplate {
  return {
    schemaVersion: 1,
    harnessId: 'heterarchy-discussion-arena',
    version: '2.0.0',
    activePresetId: presetId,
    presets: [
      {
        id: 'standard-debate',
        displayName: '표준 3자 심층 토론',
        description: '기본 3자 심층 토론',
        defaultMaxRounds: 3,
      },
      {
        id: 'blind-parallel-opening',
        displayName: '1R 독립 블라인드 토론',
        description: '1라운드 A/B 독립 병렬 응답',
        defaultMaxRounds: 4,
      },
    ],
    defaultMaxRounds: presetId === 'blind-parallel-opening' ? 4 : 3,
    system: {
      participantPreamble: '읽기 전용 근거 검증 원칙',
      untrustedTurnsGuard: '신뢰 경계 규약',
      citationHarness: '인용 링크 규약',
      injectedSteeringPrefix: '사용자 중재',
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
        blindParallel: presetId === 'blind-parallel-opening',
        convergenceGate: false,
        shortLabel: '1R 독립 초안 A',
        title: '참가자 A 독립 초안',
        instruction: '독립 작성',
      },
      {
        stepIndex: 1,
        round: 1,
        role: 'b',
        opening: true,
        blindParallel: presetId === 'blind-parallel-opening',
        convergenceGate: false,
        shortLabel: '1R 독립 초안 B',
        title: '참가자 B 독립 초안',
        instruction: '독립 작성',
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
        instruction: '결론 도출',
      },
    ],
    adaptiveRoundSteps: [
      { role: 'a', convergenceGate: false, shortLabel: 'R{{round}} A', title: '심층 A', finalShortLabel: null, finalTitle: null, instruction: '보강' },
      { role: 'b', convergenceGate: false, shortLabel: 'R{{round}} B', title: '심층 B', finalShortLabel: null, finalTitle: null, instruction: '보강' },
      { role: 'moderator', convergenceGate: true, shortLabel: 'R{{round}} 판정', title: '판정', finalShortLabel: '최종 결론', finalTitle: '최종 종합 결론', instruction: '판정' },
    ],
    humanFollowupSteps: [
      { role: 'moderator', convergenceGate: false, shortLabel: '중재 반영', title: '중재자 개입 반영', instruction: '개입 정리' },
      { role: 'a', convergenceGate: false, shortLabel: 'A 후속', title: 'A 후속', instruction: '후속' },
      { role: 'b', convergenceGate: false, shortLabel: 'B 후속', title: 'B 후속', instruction: '후속' },
      { role: 'moderator', convergenceGate: false, shortLabel: '최종 종합', title: '최종 결론', instruction: '결론' },
    ],
    injectedSteeringStep: {
      role: 'moderator',
      shortLabel: '스티어링',
      title: '중재자 방향 전환',
      instruction: '방향 전환',
    },
  };
}

const SAMPLE_PERSONAS: readonly DiscussionPersonaItem[] = [
  {
    personaId: 'perf-architect',
    displayName: '성능 아키텍트',
    description: '지연·메모리 집중 검토',
    roleScope: 'a',
    instructions: '지연시간과 캐시 히트율을 우선 검토하세요.',
    seats: null,
    builtIn: false,
    updatedAtMs: 1_700_000_000_000,
  },
  {
    personaId: 'security-auditor',
    displayName: '보안 감사관',
    description: '권한 경계 집중 검토',
    roleScope: 'b',
    instructions: '인가 경계와 크로스 사이트 공격 벡터를 검증하세요.',
    seats: null,
    builtIn: false,
    updatedAtMs: 1_700_000_000_000,
  },
  {
    personaId: 'principal-mod',
    displayName: '수석 중재자',
    description: '상충 트레이드오프 조정',
    roleScope: 'moderator',
    instructions: '근거 일치 여부로 결론을 도출하세요.',
    seats: null,
    builtIn: true,
    updatedAtMs: 1_700_000_000_000,
  },
  {
    personaId: 'sec-vs-perf',
    displayName: '보안 vs 성능 3인 세트',
    description: '아키텍트 · 중재자 · 보안감사 세트',
    roleScope: 'triad',
    instructions: '3인 세트 적용',
    seats: {
      a: 'perf-architect',
      moderator: 'principal-mod',
      b: 'security-auditor',
    },
    builtIn: true,
    updatedAtMs: 1_700_000_000_000,
  },
];

function makeSession(
  req: CreateDiscussionSessionRequest,
  overrides: Partial<DiscussionSessionResponse> = {},
): DiscussionSessionResponse {
  const now = 1_700_000_000_000;
  return {
    sessionId: 'disc-v2-1',
    requestId: req.requestId ?? 'req-v2-1',
    title: req.goal.slice(0, 48),
    goal: req.goal,
    presetId: req.presetId ?? 'standard-debate',
    harnessVersion: '2.0.0',
    status: 'completed',
    workspaceId: req.workspaceId ?? 'ws-1',
    workspaceName: req.workspaceName ?? 'heterarchy',
    workspacePath: req.workspacePath ?? '/Users/dev/herterarchy',
    models: req.models,
    attachedSkills: req.attachedSkills,
    enableWebSearch: req.enableWebSearch,
    roundCounter: 2,
    maxRounds: req.maxRounds ?? 3,
    steps: [
      {
        stepIndex: 0,
        round: 1,
        role: 'a',
        opening: true,
        blindParallel: true,
        convergenceGate: false,
        isSteering: false,
        shortLabel: '1R A',
        title: '참가자 A 1R',
        instruction: '독립 분석',
        status: 'completed',
      },
      {
        stepIndex: 1,
        round: 1,
        role: 'b',
        opening: true,
        blindParallel: true,
        convergenceGate: false,
        isSteering: false,
        shortLabel: '1R B',
        title: '참가자 B 1R',
        instruction: '독립 반론',
        status: 'completed',
      },
      {
        stepIndex: 2,
        round: 2,
        role: 'moderator',
        opening: false,
        blindParallel: false,
        convergenceGate: true,
        isSteering: false,
        shortLabel: '결론',
        title: '중재자 최종 종합',
        instruction: '결론 정리',
        status: 'completed',
      },
    ],
    activeStep: null,
    turns: [
      {
        turnSeq: 1,
        role: 'a',
        model: req.models.a.id,
        stepLabel: '1R A',
        roundIndex: 1,
        isSteering: false,
        text: '캐시 어댑터 근거는 [cache.ts](src/cache.ts#L10-L24) 입니다.',
        jobId: 'job-a-1',
        latencyMs: 1200,
        createdAtMs: now,
        reasoningSummary: null,
        events: [],
      },
      {
        turnSeq: 2,
        role: 'b',
        model: req.models.b.id,
        stepLabel: '1R B',
        roundIndex: 1,
        isSteering: false,
        text: '보안 경로는 `src/missing.rs:3-9` 검증이 필요합니다.',
        jobId: 'job-b-1',
        latencyMs: 950,
        createdAtMs: now + 500,
        reasoningSummary: null,
        events: [],
      },
      {
        turnSeq: 3,
        role: 'moderator',
        model: req.models.moderator.id,
        stepLabel: '결론',
        roundIndex: 2,
        isSteering: false,
        text: '결론: `src/cache.ts` 기반 하이브리드 캐시를 적용합니다.',
        jobId: 'job-mod-final',
        latencyMs: 1650,
        createdAtMs: now + 1000,
        reasoningSummary: null,
        events: [],
      },
    ],
    liveEvents: [],
    unavailableMessage: null,
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 1,
    startedAtMs: now,
    stepStartedAtMs: null,
    createdAtMs: now,
    updatedAtMs: now + 3000,
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.clear();
  setDesktopBridgeStub(undefined);
});

describe('Discussion Arena v2 workflows and invariants', () => {
  it('wires maxRounds, enableWebSearch, triad/seat personas, blind parallel Round 1, and settings navigation', async () => {
    const user = userEvent.setup();
    const openSettingsSpy = vi.fn();
    let emitFrame: ((frame: DiscussionStreamFrame) => void) | undefined;
    let resolveStream: (() => void) | undefined;

    const createSession = vi.fn<DiscussionRoomClient['createSession']>((req) =>
      Promise.resolve(
        makeSession(req, {
          status: 'running',
          personas: {
            a: {
              personaId: 'perf-architect',
              displayName: '성능 아키텍트',
              instructions: '지연 검토',
            },
            moderator: {
              personaId: 'principal-mod',
              displayName: '수석 중재자',
              instructions: '조정',
            },
            b: {
              personaId: 'security-auditor',
              displayName: '보안 감사관',
              instructions: '보안 검증',
            },
          },
          turns: [],
          activeStep: {
            stepIndex: 0,
            role: 'a',
            model: req.models.a.id,
            label: '1R 독립 초안 A',
            title: '참가자 A 독립 초안',
            round: 1,
          },
          activeSteps: [
            {
              stepIndex: 0,
              role: 'a',
              model: req.models.a.id,
              label: '1R 독립 초안 A',
              title: '참가자 A 독립 초안',
              round: 1,
            },
            {
              stepIndex: 1,
              role: 'b',
              model: req.models.b.id,
              label: '1R 독립 초안 B',
              title: '참가자 B 독립 초안',
              round: 1,
            },
          ],
        }),
      ),
    );

    const discussionClient: DiscussionRoomClient = {
      fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>((preset) =>
        Promise.resolve(makeHarness(preset ?? 'standard-debate')),
      ),
      listPersonas: vi.fn(() => Promise.resolve({ personas: SAMPLE_PERSONAS })),
      createSession,
      streamSession: vi.fn<DiscussionRoomClient['streamSession']>(async (_sessionId, onFrame) => {
        emitFrame = onFrame;
        await new Promise<void>((resolve) => {
          resolveStream = resolve;
        });
      }),
      submitIntervention: vi.fn(),
      stopSession: vi.fn(),
    };

    render(
      <DiscussionRoom
        active
        activeWorkspaceId="ws-1"
        activeWorkspaceName="heterarchy"
        discussionClient={discussionClient}
        onOpenPersonaSettings={openSettingsSpy}
      />,
    );

    await user.click(await screen.findByTestId('discussion-packs-tab'));
    const triadBar = await screen.findByTestId('discussion-triad-persona-bar');
    await user.click(within(triadBar).getByTestId('discussion-triad-persona-sec-vs-perf'));

    // Per-seat persona dropdowns inside DiscussionTriadStage cards are intentionally omitted
    // because seat personas are managed in Settings; quick settings link in top nav still navigates.
    expect(screen.queryByTestId('discussion-seat-persona-a')).toBeNull();
    expect(screen.queryByTestId('discussion-seat-persona-moderator')).toBeNull();
    expect(screen.queryByTestId('discussion-seat-persona-b')).toBeNull();

    await user.click(screen.getByTestId('discussion-open-persona-settings-btn'));
    expect(openSettingsSpy).toHaveBeenCalledTimes(1);

    await user.click(screen.getByTestId('discussion-preset-blind-parallel-opening'));
    const maxRoundsSelect = screen.getByTestId<HTMLSelectElement>('discussion-max-rounds-select');
    expect(maxRoundsSelect.value).toBe('4');

    await user.selectOptions(maxRoundsSelect, '5');
    const webSearchBtn = screen.getByTestId('discussion-web-search-toggle');
    expect(webSearchBtn.getAttribute('data-active')).toBe('true');
    expect(webSearchBtn.getAttribute('data-burst')).toBe('false');
    expect(screen.getByTestId('discussion-web-search-state-badge').textContent).toBe('ON');

    // Toggle OFF: crisp OFF badge + retracted state
    await user.click(webSearchBtn);
    expect(webSearchBtn.getAttribute('data-active')).toBe('false');
    expect(webSearchBtn.getAttribute('data-burst')).toBe('true');
    expect(webSearchBtn.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('discussion-web-search-state-badge').textContent).toBe('OFF');

    // Toggle ON: triggers information-scanning animation (data-burst="true" + data-active="true")
    await user.click(webSearchBtn);
    expect(webSearchBtn.getAttribute('data-active')).toBe('true');
    expect(webSearchBtn.getAttribute('data-burst')).toBe('true');
    expect(screen.getByTestId('discussion-web-search-state-badge').textContent).toBe('ON');
    const activeScanSvg = webSearchBtn.querySelector('.web-search-scan-icon');
    expect(activeScanSvg?.getAttribute('data-active')).toBe('true');
    expect(activeScanSvg?.getAttribute('data-burst')).toBe('true');
    expect(activeScanSvg?.querySelector('.web-search-loupe')).not.toBeNull();
    expect(activeScanSvg?.querySelector('.web-search-scan-beam')).not.toBeNull();

    // Toggle OFF again for session creation payload assertion below
    await user.click(webSearchBtn);

    await user.type(screen.getByLabelText('공통 목표'), '블라인드 1R 병렬 검증');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));

    await waitFor(() => {
      expect(createSession).toHaveBeenCalledTimes(1);
    });
    const capturedCreateReq = createSession.mock.calls[0]?.[0];
    expect(capturedCreateReq?.presetId).toBe('blind-parallel-opening');
    expect(capturedCreateReq?.maxRounds).toBe(5);
    expect(capturedCreateReq?.enableWebSearch).toBe(false);
    expect(capturedCreateReq?.personas?.triadPersonaId).toBe('sec-vs-perf');

    // Emit distinct step live events for simultaneous A (stepIndex: 0) and B (stepIndex: 1).
    emitFrame?.({
      kind: 'live_event',
      liveEvent: {
        sessionId: 'disc-v2-1',
        revision: 2,
        stepIndex: 0,
        role: 'a',
        event: {
          sequence: 1,
          eventType: 'item.completed',
          itemType: 'command_execution',
          status: 'completed',
          actionKind: 'files',
          actionLabel: '파일 읽는 중',
          detail: 'src/cache.ts',
          reasoningSummary: null,
          textPreview: null,
        },
      },
    });
    emitFrame?.({
      kind: 'live_event',
      liveEvent: {
        sessionId: 'disc-v2-1',
        revision: 3,
        stepIndex: 1,
        role: 'b',
        event: {
          sequence: 1,
          eventType: 'item.completed',
          itemType: 'reasoning',
          status: 'completed',
          actionKind: 'thinking',
          actionLabel: '보안 감사 중',
          detail: 'auth-boundary',
          reasoningSummary: '인가 경계 분석 중',
          textPreview: null,
        },
      },
    });

    const parallelRow = await screen.findByTestId('discussion-blind-parallel-active-row');
    expect(within(parallelRow).getByTestId('discussion-active-turn-card-a')).toBeTruthy();
    expect(within(parallelRow).getByTestId('discussion-active-turn-card-b')).toBeTruthy();
    expect(screen.getByTestId('discussion-seat-persona-badge-a').textContent).toContain(
      '성능 아키텍트',
    );
    expect(screen.getByTestId('discussion-seat-persona-badge-b').textContent).toContain(
      '보안 감사관',
    );
    expect(document.body.textContent).toContain('src/cache.ts');
    expect(document.body.textContent).toContain('인가 경계 분석 중');

    resolveStream?.();
  });

  it('notifies ONLY on live transition to quota halt, supports seat swap + resume, and avoids false notification on restore', async () => {
    const user = userEvent.setup();
    const notifySpy = vi.fn<(input: { readonly title: string; readonly body: string }) => void>();
    setDesktopBridgeStub(makeStubBridge(notifySpy));

    const controllerRef = createRef<DiscussionRoomHandle>();
    let emitFrame: ((frame: DiscussionStreamFrame) => void) | undefined;
    let streamCount = 0;

    const resumeSession = vi.fn<NonNullable<DiscussionRoomClient['resumeSession']>>((sessionId, req) =>
      Promise.resolve(
        makeSession(
          {
            requestId: 'req-resumed',
            goal: '복구 토론',
            presetId: 'standard-debate',
            maxRounds: 3,
            enableWebSearch: true,
            models: req?.models ?? {
              a: {
                id: DEFAULT_BENCHMARK_MODEL.id,
                modelId: DEFAULT_BENCHMARK_MODEL.id,
                provider: DEFAULT_BENCHMARK_MODEL.provider,
                effect: DEFAULT_BENCHMARK_MODEL.defaultEffect,
                label: DEFAULT_BENCHMARK_MODEL.displayName,
              },
              moderator: {
                id: DEFAULT_BENCHMARK_MODEL.id,
                modelId: DEFAULT_BENCHMARK_MODEL.id,
                provider: DEFAULT_BENCHMARK_MODEL.provider,
                effect: DEFAULT_BENCHMARK_MODEL.defaultEffect,
                label: DEFAULT_BENCHMARK_MODEL.displayName,
              },
              b: {
                id: 'claude-sonnet-5-5',
                modelId: 'claude-sonnet-5-5',
                provider: 'agy',
                effect: 'high',
                label: 'Claude 5.5',
              },
            },
            attachedSkills: [],
            workspaceId: null,
            workspaceName: null,
            workspacePath: null,
          },
          { sessionId, status: 'completed' },
        ),
      ),
    );

    const discussionClient: DiscussionRoomClient = {
      fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>(() =>
        Promise.resolve(makeHarness()),
      ),
      createSession: vi.fn<DiscussionRoomClient['createSession']>((req) =>
        Promise.resolve(
          makeSession(req, {
            sessionId: 'disc-quota-1',
            status: 'running',
            turns: [],
            activeStep: {
              stepIndex: 1,
              role: 'b',
              model: req.models.b.id,
              label: '1R B',
              title: '참가자 B 1R',
              round: 1,
            },
          }),
        ),
      ),
      streamSession: vi.fn<DiscussionRoomClient['streamSession']>(async (_sessionId, onFrame) => {
        streamCount += 1;
        emitFrame = onFrame;
        if (streamCount === 1) {
          await new Promise<void>(() => {
            // stays open until halt snapshot arrives
          });
        }
      }),
      submitIntervention: vi.fn(),
      stopSession: vi.fn(),
      resumeSession,
    };

    render(
      <DiscussionRoom
        active
        controllerRef={controllerRef}
        discussionClient={discussionClient}
      />,
    );

    // Restoring an already completed historical session must NOT trigger desktop notifications.
    act(() => {
      controllerRef.current?.restoreSession({
        sessionId: 'old-finished-1',
        workspaceId: null,
        workspaceName: null,
        workspacePath: null,
        title: '과거 완료 토론',
        goal: '과거 완료 토론',
        models: {
          a: BENCHMARK_MODELS[0] ?? DEFAULT_BENCHMARK_MODEL,
          moderator: DEFAULT_BENCHMARK_MODEL,
          b: BENCHMARK_MODELS[1] ?? DEFAULT_BENCHMARK_MODEL,
        },
        effects: { a: 'high', moderator: 'high', b: 'high' },
        attachedSkillIds: [],
        steps: [],
        turns: [],
        status: 'completed',
        result: { requestId: 'old-finished-1', status: 'completed', turns: [] },
        unavailableMessage: null,
        roundCounter: 2,
        updatedAtMs: 1_700_000_000_000,
      });
    });
    expect(notifySpy).not.toHaveBeenCalled();

    // Go back to setup and start a live session that hits quota exhaustion on seat B.
    await user.click(await screen.findByRole('button', { name: '토론 설정' }));
    const goalBox = await screen.findByLabelText('공통 목표');
    await user.type(goalBox, '한도 소진 복구 검증');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));

    const runningReq: CreateDiscussionSessionRequest = await waitFor(() => {
      expect(emitFrame).toBeDefined();
      return {
        requestId: 'req-quota',
        goal: '한도 소진 복구 검증',
        presetId: 'standard-debate',
        maxRounds: 3,
        enableWebSearch: true,
        models: {
          a: {
            id: 'gpt-6.2-sol',
            modelId: 'gpt-6.2-sol',
            provider: 'codex',
            effect: 'high',
            label: 'GPT 6.2',
          },
          moderator: {
            id: 'gpt-6.2-sol',
            modelId: 'gpt-6.2-sol',
            provider: 'codex',
            effect: 'high',
            label: 'GPT 6.2',
          },
          b: {
            id: 'gpt-6.1-terra',
            modelId: 'gpt-6.1-terra',
            provider: 'codex',
            effect: 'high',
            label: 'GPT 6.1',
          },
        },
        attachedSkills: [],
        workspaceId: null,
        workspaceName: null,
        workspacePath: null,
      };
    });

    emitFrame?.({
      kind: 'snapshot',
      session: makeSession(runningReq, {
        sessionId: 'disc-quota-1',
        status: 'partial',
        quotaExhaustedRole: 'b',
        unavailableMessage: '참가자 B 사용 한도 소진',
        steps: [
          {
            stepIndex: 0,
            round: 1,
            role: 'a',
            opening: true,
            convergenceGate: false,
            isSteering: false,
            shortLabel: '1R A',
            title: 'A 1R',
            instruction: '분석',
            status: 'completed',
          },
          {
            stepIndex: 1,
            round: 1,
            role: 'b',
            opening: true,
            convergenceGate: false,
            isSteering: false,
            shortLabel: '1R B',
            title: 'B 1R',
            instruction: '반론',
            status: 'failed',
          },
        ],
        turns: [
          {
            turnSeq: 1,
            role: 'a',
            model: 'gpt-6.2-sol',
            stepLabel: '1R A',
            roundIndex: 1,
            isSteering: false,
            text: 'A 완료 발언',
            jobId: 'j-a',
            createdAtMs: 1_700_000_000_000,
            reasoningSummary: null,
            events: [],
          },
        ],
      }),
    });

    const recoveryBar = await screen.findByTestId('discussion-resume-recovery-bar');
    expect(recoveryBar.textContent).toContain('참가자 B 모델의 사용 한도가 소진');
    expect(notifySpy).toHaveBeenCalledWith(
      expect.objectContaining({ title: '토론 일시 정지 (조치 필요)' }),
    );

    // Swap model for Seat B and click Resume.
    const seatBRecovery = within(recoveryBar).getByTestId('discussion-resume-seat-b');
    await user.click(within(seatBRecovery).getByRole('button', { name: /참가자 B 재개 모델/ }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Gemini 4 Carbon' }));

    await user.click(screen.getByTestId('discussion-resume-submit-button'));
    await waitFor(() => {
      expect(resumeSession).toHaveBeenCalledTimes(1);
    });
    expect(resumeSession.mock.calls[0]?.[1]?.models?.b.id).toBe('gemini-4-carbon');
  });

  it('verifies citations with snippet drawer, gates ADR commit behind explicit human approval, and exports markdown conclusion', async () => {
    const user = userEvent.setup();
    const createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-md');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    const adrDraft: DiscussionAdrDraftResponse = {
      sessionId: 'disc-adr-1',
      moderatorModel: 'gpt-6.2-sol',
      title: '하이브리드 캐시 아키텍처 결정',
      suggestedPath: '03_Decisions/ADR-cache.md',
      tags: ['cache', 'architecture'],
      markdownBody: '# ADR\n결정 내용 본문',
      approvalToken: 'tok-adr-99',
      generatedAtMs: 1_700_000_002_000,
    };

    const verifyCitations = vi.fn(() =>
      Promise.resolve({
        items: [
          {
            rawTarget: 'src/cache.ts#L10-L24',
            kind: 'file' as const,
            verified: true,
            relativePath: 'src/cache.ts',
            startLine: 10,
            endLine: 24,
            totalLines: 120,
            reason: null,
          },
          {
            rawTarget: 'src/missing.rs:3-9',
            kind: 'file' as const,
            verified: false,
            relativePath: null,
            startLine: 3,
            endLine: 9,
            totalLines: null,
            reason: 'not found',
          },
        ],
      }),
    );

    const readSourceSnippet = vi.fn(() =>
      Promise.resolve({
        relativePath: 'src/cache.ts',
        startLine: 10,
        endLine: 12,
        totalLines: 120,
        lines: [
          { lineNumber: 10, content: 'export function invalidateCache(): void {' },
          { lineNumber: 11, content: '  store.clear();' },
          { lineNumber: 12, content: '}' },
        ],
      }),
    );

    const createAdrDraft = vi.fn<NonNullable<DiscussionRoomClient['createAdrDraft']>>(() =>
      Promise.resolve(adrDraft),
    );
    const commitAdr = vi.fn<NonNullable<DiscussionRoomClient['commitAdr']>>((_sessionId, req) =>
      Promise.resolve({
        sessionId: 'disc-adr-1',
        receipt: {
          noteId: 'note-1',
          path: req.path,
          contentHash: 'abc123',
          wikilink: '[[ADR-cache]]',
          savedAtMs: 1_700_000_005_000,
        },
      }),
    );

    const discussionClient: DiscussionRoomClient = {
      fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>(() =>
        Promise.resolve(makeHarness()),
      ),
      createSession: vi.fn<DiscussionRoomClient['createSession']>((req) =>
        Promise.resolve(makeSession(req, { sessionId: 'disc-adr-1', status: 'completed' })),
      ),
      streamSession: vi.fn(() => Promise.resolve()),
      submitIntervention: vi.fn(),
      stopSession: vi.fn(),
      verifyCitations,
      readSourceSnippet,
      createAdrDraft,
      commitAdr,
    };

    const roomRef = createRef<DiscussionRoomHandle>();
    function HarnessWithSidebar(): ReactElement {
      const [sessionSnap, setSessionSnap] = useState<DiscussionSessionSnapshot | null>(null);
      return (
        <>
          <DiscussionRoom
            active
            controllerRef={roomRef}
            activeWorkspaceId="ws-1"
            activeWorkspaceName="heterarchy"
            activeWorkspacePath="/Users/dev/herterarchy"
            onSessionChange={setSessionSnap}
            discussionClient={discussionClient}
          />
          <DiscussionRightPane
            open
            session={sessionSnap}
            allSessions={sessionSnap !== null ? [sessionSnap] : []}
            activeWorkspacePath="/Users/dev/herterarchy"
            compactionBusy={false}
            externalTabRequest={{ tab: 'artifacts', nonce: 1 }}
            onClose={() => undefined}
            onSelectSession={() => undefined}
            onScrollToTurnSeq={() => undefined}
            onVerifyCitations={verifyCitations}
            onOpenCitationPreview={(params) => {
              roomRef.current?.openCitationPreview?.(params);
            }}
          />
        </>
      );
    }

    render(<HarnessWithSidebar />);

    await user.type(screen.getByLabelText('공통 목표'), 'ADR 및 인용 검증');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));

    await screen.findByRole('region', { name: '토론 결론' });
    expect(screen.queryByRole('button', { name: '토론 기록 복사' })).toBeNull();
    expect(screen.queryByTestId('discussion-sources-section')).toBeNull();
    expect(screen.getByTestId('discussion-sources-sidebar-hint')).toBeTruthy();

    // Transparent icon-only verified (green check) vs unverified (red slashed circle) badges in right sidebar + snippet preview drawer.
    const verifiedBadge = await screen.findByTestId('discussion-pane-citation-verified-badge');
    expect(verifiedBadge.textContent).toBe('');
    expect(verifiedBadge.className).toContain('bg-transparent');
    expect(verifiedBadge.className).toContain('text-[var(--success)]');
    expect(verifiedBadge.querySelector('svg')).not.toBeNull();

    const unverifiedBadge = screen.getByTestId('discussion-pane-citation-unverified-badge');
    expect(unverifiedBadge.textContent).toBe('');
    expect(unverifiedBadge.getAttribute('aria-label')).toBe('경로 미확인');
    expect(unverifiedBadge.className).toContain('bg-transparent');
    expect(unverifiedBadge.className).toContain('text-[var(--error)]');
    expect(unverifiedBadge.querySelector('svg')).not.toBeNull();

    await user.click(screen.getByTestId('discussion-pane-citation-preview-button'));
    const drawer = await screen.findByTestId('discussion-source-preview-drawer');
    expect(drawer.textContent).toContain('invalidateCache');
    expect(readSourceSnippet).toHaveBeenCalledWith(
      expect.objectContaining({
        workspacePath: '/Users/dev/herterarchy',
        relativePath: 'src/cache.ts',
        startLine: 10,
        endLine: 24,
      }),
    );
    await user.click(within(drawer).getByRole('button', { name: '코드 미리보기 닫기' }));

    // Conclusion .md export triggers blob URL generation + download click.
    await user.click(screen.getByTestId('discussion-export-md-button'));
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);

    // Authority invariant: ADR draft opens modal without committing until explicit human approval.
    await user.click(screen.getByTestId('discussion-adr-draft-button'));
    const adrModal = await screen.findByTestId('discussion-adr-approval-modal');
    expect(createAdrDraft).toHaveBeenCalledTimes(1);
    expect(commitAdr).not.toHaveBeenCalled();

    const titleInput = within(adrModal).getByLabelText('제목');
    await user.clear(titleInput);
    await user.type(titleInput, '수정된 캐시 ADR 제목');
    await user.click(within(adrModal).getByTestId('discussion-adr-approve-submit'));

    await waitFor(() => {
      expect(commitAdr).toHaveBeenCalledTimes(1);
    });
    expect(commitAdr).toHaveBeenCalledWith(
      'disc-adr-1',
      expect.objectContaining({
        title: '수정된 캐시 ADR 제목',
        approvalToken: 'tok-adr-99',
        humanApproved: true,
      }),
    );
    expect((await screen.findByTestId('discussion-adr-saved-badge')).textContent).toContain(
      'Alexandria 보관됨',
    );
  });

  it('transitions cleanly through Planning Stage 1 -> FloatingComposer Stage 2 and launches workspace execution + renders forked branches in App sidebar', async () => {
    const user = userEvent.setup();
    setDesktopBridgeStub(makeStubBridge());

    const launchSpy = vi.fn<(payload: DiscussionPlannedExecutionPayload) => Promise<void>>(() =>
      Promise.resolve(),
    );

    const planDraft: DiscussionPlanHandoffResponse = {
      sessionId: 'disc-root-1',
      moderatorModel: 'gpt-6.2-sol',
      planTitle: '캐시 워커 분리 구현 계획',
      planPrompt: '1. CacheAdapter 인터페이스 분리\n2. Redis TTL 워커 추가',
      recommendedMode: 'swarm',
      citedPaths: ['src/cache.ts'],
      generatedAtMs: 1_700_000_010_000,
    };

    const standaloneClient: DiscussionRoomClient = {
      fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>(() =>
        Promise.resolve(makeHarness()),
      ),
      createSession: vi.fn<DiscussionRoomClient['createSession']>((req) =>
        Promise.resolve(makeSession(req, { sessionId: 'disc-root-1', status: 'completed' })),
      ),
      streamSession: vi.fn<DiscussionRoomClient['streamSession']>(() => Promise.resolve()),
      submitIntervention: vi.fn<DiscussionRoomClient['submitIntervention']>(),
      stopSession: vi.fn<DiscussionRoomClient['stopSession']>(),
      planHandoff: vi.fn<NonNullable<DiscussionRoomClient['planHandoff']>>(() =>
        Promise.resolve(planDraft),
      ),
    };

    render(
      <DiscussionRoom
        active
        activeWorkspaceId="ws-1"
        activeWorkspaceName="heterarchy"
        discussionClient={standaloneClient}
        onLaunchPlannedExecution={launchSpy}
      />,
    );

    await user.type(screen.getByLabelText('공통 목표'), '캐시 워커 계획');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));
    await screen.findByTestId('discussion-start-planning-button');

    // Stage 1: Planning Review defaults to rendered Markdown preview, switches cleanly to edit mode.
    await user.click(screen.getByTestId('discussion-start-planning-button'));
    const planningStage = await screen.findByTestId('discussion-handoff-planning-stage');
    expect(
      within(planningStage).getByTestId('discussion-handoff-markdown-preview').textContent,
    ).toContain('CacheAdapter');
    await user.click(within(planningStage).getByTestId('discussion-handoff-mode-edit'));
    const planTextarea = within(planningStage).getByTestId<HTMLTextAreaElement>(
      'discussion-handoff-plan-textarea',
    );
    expect(planTextarea.value).toContain('CacheAdapter');
    await user.type(planTextarea, '\n3. 통합 테스트 검증');

    // Approve -> Stage 2 (Execution setup with rendered Markdown preview by default + direct edit toggle)
    await user.click(within(planningStage).getByTestId('discussion-handoff-approve-plan-button'));
    const execStage = await screen.findByTestId('discussion-handoff-execution-stage');
    expect(
      within(execStage).getByTestId('discussion-handoff-exec-markdown-preview').textContent,
    ).toContain('통합 테스트 검증');
    await user.click(within(execStage).getByTestId('discussion-handoff-exec-mode-edit'));
    const composerBox = within(execStage).getByRole<HTMLTextAreaElement>('textbox');
    expect(composerBox.value).toContain('3. 통합 테스트 검증');
    await user.click(within(execStage).getByRole('button', { name: '개발 시작 프롬프트 보내기' }));

    await waitFor(() => {
      expect(launchSpy).toHaveBeenCalledTimes(1);
    });
    const launchPayload = launchSpy.mock.calls[0]?.[0];
    expect(launchPayload?.sessionId).toBe('disc-root-1');
    expect(launchPayload?.executionMode).toBe('swarm');
    expect(launchPayload?.promptText).toContain('3. 통합 테스트 검증');

    // Full <App> integration: Fork modal creates branch session in ProjectSidebar & Handoff switches to Thread + RightWorkspacePane.
    cleanup();
    const appClient = new GatewayClient({
      fetchImpl: () => Promise.resolve(new Response('{}', { status: 404 })),
    });
    vi.spyOn(appClient, 'healthz').mockResolvedValue({ status: 'alive', requestId: 'req-hz-1' });
    vi.spyOn(appClient, 'getDiscussionHarnessTemplate').mockResolvedValue(makeHarness());
    vi.spyOn(appClient, 'listDiscussions').mockResolvedValue({ sessions: [] });
    vi.spyOn(appClient, 'listDiscussionPersonas').mockResolvedValue({ personas: SAMPLE_PERSONAS });
    vi.spyOn(appClient, 'listForgeLocations').mockResolvedValue([]);
    vi.spyOn(appClient, 'listWorkspaceScopes').mockResolvedValue([]);
    vi.spyOn(appClient, 'fetchConsoleProjects').mockResolvedValue({ projects: [] });
    vi.spyOn(appClient, 'fetchConsoleItemMetadata').mockResolvedValue({ items: [] });
    vi.spyOn(appClient, 'createDiscussion').mockImplementation((req) =>
      Promise.resolve(
        makeSession(req, {
          sessionId: 'disc-app-root',
          status: 'completed',
          workspaceId: null,
          workspaceName: null,
          workspacePath: null,
        }),
      ),
    );
    vi.spyOn(appClient, 'forkDiscussionSession').mockImplementation((sessionId, req) =>
      Promise.resolve(
        makeSession(
          {
            requestId: 'req-fork-1',
            goal: '캐시 워커 계획',
            presetId: 'standard-debate',
            maxRounds: 3,
            enableWebSearch: true,
            models: {
              a: {
                id: 'gpt-6.2-sol',
                modelId: 'gpt-6.2-sol',
                provider: 'codex',
                effect: 'high',
                label: 'GPT 6.2',
              },
              moderator: {
                id: 'gpt-6.2-sol',
                modelId: 'gpt-6.2-sol',
                provider: 'codex',
                effect: 'high',
                label: 'GPT 6.2',
              },
              b: {
                id: 'gpt-6.1-terra',
                modelId: 'gpt-6.1-terra',
                provider: 'codex',
                effect: 'high',
                label: 'GPT 6.1',
              },
            },
            attachedSkills: [],
            workspaceId: null,
            workspaceName: null,
            workspacePath: null,
          },
          {
            sessionId: 'disc-app-branch-1',
            title: `Branch ${req.branchLabel}`,
            parentSessionId: sessionId,
            forkedFromTurnSeq: req.upToTurnSeq,
            branchLabel: req.branchLabel,
            status: 'completed',
            workspaceId: null,
            workspaceName: null,
            workspacePath: null,
          },
        ),
      ),
    );
    vi.spyOn(appClient, 'planDiscussionHandoff').mockResolvedValue({
      ...planDraft,
      sessionId: 'disc-app-branch-1',
    });

    const sendChatSpy = vi
      .spyOn(appClient, 'sendConsoleChat')
      .mockRejectedValue(new Error('not used'));

    render(
      <App
        client={appClient}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
        desktopBridge={makeStubBridge()}
        initialCenterView="discussion"
        skipInitialFetch={true}
      />,
    );

    const room = await screen.findByRole('region', { name: '모델 토론' });
    await user.type(within(room).getByLabelText('공통 목표'), '앱 통합 분기 및 전환');
    await user.click(within(room).getByRole('button', { name: '토론 시작' }));
    await within(room).findByRole('region', { name: '토론 결론' });

    // Open Fork modal on first turn and create a child branch.
    const forkButtons = within(room).getAllByTestId('discussion-turn-fork-button');
    const firstForkButton = forkButtons[0];
    expect(firstForkButton).toBeDefined();
    if (firstForkButton !== undefined) {
      await user.click(firstForkButton);
    }
    const forkModal = await screen.findByTestId('discussion-fork-modal');
    await user.type(within(forkModal).getByLabelText('브런치 이름'), 'Redis 캐시 대안');
    await user.click(within(forkModal).getByTestId('discussion-fork-confirm-button'));

    const branchRow = await screen.findByTestId('sidebar-recent-thread-disc-app-branch-1');
    expect(branchRow.getAttribute('data-thread-branch')).toBe('true');
    expect(branchRow.getAttribute('data-parent-thread-id')).toBe('disc-app-root');
    expect(within(room).getByTestId('discussion-branch-badge').textContent).toContain(
      'Branch Redis 캐시 대안',
    );
    expect(sendChatSpy).not.toHaveBeenCalled();

    // Also launch Planning -> Approve -> Execution Handoff directly inside <App> and verify transition to 'thread' + RightWorkspacePane.
    await user.click(within(room).getByTestId('discussion-start-planning-button'));
    const appPlanStage = await within(room).findByTestId('discussion-handoff-planning-stage');
    await user.click(within(appPlanStage).getByTestId('discussion-handoff-approve-plan-button'));
    const appExecStage = await within(room).findByTestId('discussion-handoff-execution-stage');
    await user.click(within(appExecStage).getByRole('button', { name: '개발 시작 프롬프트 보내기' }));

    await waitFor(() => {
      expect(screen.getByTestId('discussion-stage-container').hidden).toBe(true);
    });
    expect(screen.getByRole('tab', { name: 'Swarm 실시간', selected: true })).toBeTruthy();
  });

  it('displays live in-app toast on test notification even without OS banner support, persists history next to Heterarchy, and deep-links to discussion sessions', async () => {
    const user = userEvent.setup();
    const appClient = new GatewayClient({
      fetchImpl: () => Promise.resolve(new Response('{}', { status: 404 })),
    });
    vi.spyOn(appClient, 'getDiscussionHarnessTemplate').mockResolvedValue(makeHarness());
    vi.spyOn(appClient, 'listDiscussionPersonas').mockResolvedValue({ personas: [] });
    const targetSession = makeSession(
      {
        requestId: 'req-notif-1',
        goal: '알림 딥링크 대상 토론',
        presetId: 'standard-debate',
        maxRounds: 3,
        enableWebSearch: true,
        models: {
          a: {
            id: 'gpt-6.2-sol',
            modelId: 'gpt-6.2-sol',
            provider: 'codex',
            effect: 'high',
            label: 'GPT 6.2',
          },
          moderator: {
            id: 'gpt-6.2-sol',
            modelId: 'gpt-6.2-sol',
            provider: 'codex',
            effect: 'high',
            label: 'GPT 6.2',
          },
          b: {
            id: 'gpt-6.1-terra',
            modelId: 'gpt-6.1-terra',
            provider: 'codex',
            effect: 'high',
            label: 'GPT 6.1',
          },
        },
        attachedSkills: [],
        workspaceId: null,
        workspaceName: null,
        workspacePath: null,
      },
      {
        sessionId: 'disc-notif-target',
        title: '알림 딥링크 대상 토론',
        status: 'completed',
      },
    );
    const getDiscussionSpy = vi
      .spyOn(appClient, 'getDiscussion')
      .mockResolvedValue(targetSession);

    // Seed an expired notification (> 3 days old) in localStorage and verify automatic 3-day TTL pruning!
    window.localStorage.setItem(
      NOTIFICATION_HISTORY_STORAGE_KEY,
      JSON.stringify([
        {
          id: 'expired-old-1',
          title: '4일 전 만료 알림',
          body: '3일 초과 알림은 자동 삭제되어야 합니다.',
          category: 'system',
          tone: 'info',
          createdAtMs: Date.now() - NOTIFICATION_RETENTION_MS - 60_000,
          read: false,
          nativeDelivered: false,
        },
      ]),
    );

    render(
      <App
        client={appClient}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
        desktopBridge={makeStubBridge()}
        initialCenterView="settings"
        skipInitialFetch={true}
      />,
    );

    // Expired (> 3 days) notification was pruned automatically -> zero unread badge beside Heterarchy.
    defaultNotificationCenterStore.pruneExpired(Date.now());
    expect(screen.getByTestId('sidebar-notification-bell-button')).toBeTruthy();
    expect(screen.queryByTestId('sidebar-notification-unread-badge')).toBeNull();

    // Open "설정" tab (settings-section-cli) in Settings and click "테스트 알림 보내기".
    await user.click(screen.getByTestId('settings-section-cli'));
    await user.click(screen.getByTestId('test-desktop-notification-btn'));

    // Even when OS sendNotification is absent/suppressed, live in-app toast & unread badge appear immediately.
    const toast = await screen.findByTestId('in-app-notification-toast');
    expect(toast.textContent).toContain('Heterarchy 데스크톱 알림 테스트');
    expect(screen.getByTestId('sidebar-notification-unread-badge').textContent).toBe('1');
    expect(window.localStorage.getItem(NOTIFICATION_HISTORY_STORAGE_KEY)).not.toBeNull();

    await user.click(within(toast).getByTestId('dismiss-notification-toast-btn'));
    await waitFor(() => {
      expect(screen.queryByTestId('in-app-notification-toast')).toBeNull();
    });
    expect(screen.getByTestId('sidebar-notification-unread-badge').textContent).toBe('1');

    // Emit a Discussion completion notification with targetSessionId.
    await act(async () => {
      await triggerDesktopNotification('토론 완료', '알림 딥링크 대상 토론 결론 도출 완료', {
        category: 'discussion',
        tone: 'success',
        targetSessionId: 'disc-notif-target',
      });
    });
    expect(screen.getByTestId('sidebar-notification-unread-badge').textContent).toBe('2');

    // Open Notification History popover right next to "Heterarchy".
    await user.click(screen.getByTestId('sidebar-notification-bell-button'));
    const popover = await screen.findByTestId('sidebar-notification-popover');
    expect(popover.textContent).toContain('알림 히스토리');
    expect(popover.textContent).toContain('최대 3일 보관');
    expect(popover.textContent).not.toContain('4일 전 만료 알림');
    expect(popover.textContent).toContain('알림 딥링크 대상 토론 결론 도출 완료');

    // Click the Discussion notification item -> marks read, navigates to Discussion view & loads target session!
    await user.click(within(popover).getByText('토론 완료'));
    await waitFor(() => {
      expect(getDiscussionSpy).toHaveBeenCalledWith('disc-notif-target');
      expect(screen.getByTestId('discussion-stage-container').hidden).toBe(false);
    });
    expect(screen.getByTestId('sidebar-notification-unread-badge').textContent).toBe('1');

    // Reopen popover -> mark all read -> clear all history.
    await user.click(screen.getByTestId('sidebar-notification-bell-button'));
    const reopenedPopover = await screen.findByTestId('sidebar-notification-popover');
    await user.click(within(reopenedPopover).getByTestId('notification-mark-all-read-btn'));
    expect(screen.queryByTestId('sidebar-notification-unread-badge')).toBeNull();

    await user.click(within(reopenedPopover).getByTestId('notification-clear-all-btn'));
    expect(within(reopenedPopover).getByTestId('notification-history-empty')).toBeTruthy();
    expect(window.localStorage.getItem(NOTIFICATION_HISTORY_STORAGE_KEY)).toBeNull();
  });
});
