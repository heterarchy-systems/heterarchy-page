import { installDesktopBridge } from '../helpers/desktopBridgeStub';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  HeterarchyDesktopBridge,
} from '../../src/shared/ipc';
import App from '../../src/renderer/App';
import { i18n } from '../../src/renderer/i18n';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type {
  CreateDiscussionSessionRequest,
  DiscussionHarnessTemplate,
  DiscussionSessionResponse,
  DiscussionStreamFrame,
} from '../../src/renderer/api/types';
import {
  DiscussionRoom,
  type DiscussionRoomClient,
  type DiscussionRoomHandle,
  type DiscussionSessionSnapshot,
} from '../../src/renderer/components/center/DiscussionRoom';
import type { WorkspaceSkillView } from '../../src/renderer/components/types/uiModels';
import { TEST_PROJECT, rememberSelectedProject } from '../fixtures/consoleProject';

import { createStubDesktopBridge } from '../helpers/desktopBridgeStub';

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

function createStubBridge(pickedPath: string | null = '/Users/dev/demo-repo'): HeterarchyDesktopBridge {
  return createStubDesktopBridge({
    pickedPath,
    appInfo: { gatewayUrl: 'https://gateway.example.com' },
    terminalCapability: { reason: 'Status-only capability in Electron sandbox' },
  });
}

function makeMockHarness(presetId = 'standard-debate'): DiscussionHarnessTemplate {
  return {
    schemaVersion: 1,
    harnessId: 'heterarchy-discussion-arena',
    version: '1.0.0',
    activePresetId: presetId,
    presets: [
      {
        id: 'standard-debate',
        displayName: '표준 3자 심층 토론',
        description: '기본 3자 심층 토론',
        defaultMaxRounds: 4,
      },
      {
        id: 'architecture-critique',
        displayName: '아키텍처 감사·비평',
        description: '설계 검증 집중',
        defaultMaxRounds: 3,
      },
    ],
    defaultMaxRounds: presetId === 'architecture-critique' ? 3 : 4,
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
      { stepIndex: 2, round: 1, role: 'moderator', opening: false, convergenceGate: false, shortLabel: '중재 1R', title: '중재자 1라운드 요약', instruction: '요약' },
      { stepIndex: 3, round: 2, role: 'a', opening: false, convergenceGate: false, shortLabel: 'A 반론', title: '참가자 A 재반론', instruction: '반론' },
      { stepIndex: 4, round: 2, role: 'b', opening: false, convergenceGate: false, shortLabel: 'B 반론', title: '참가자 B 재반론', instruction: '반론' },
      { stepIndex: 5, round: 2, role: 'moderator', opening: false, convergenceGate: true, shortLabel: '판정/결론', title: '중재자 수렴 판정', instruction: '수렴 판정' },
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

function makeMockSession(
  req: CreateDiscussionSessionRequest,
  overrides: Partial<DiscussionSessionResponse> = {},
): DiscussionSessionResponse {
  const initialSteps = makeMockHarness(req.presetId ?? 'standard-debate').initialSteps.map((s) => ({
    ...s,
    isSteering: false,
    status: 'pending' as const,
  }));
  return {
    sessionId: req.requestId ?? 'session-mock-1',
    requestId: req.requestId ?? 'req-mock-1',
    title: req.goal,
    goal: req.goal,
    presetId: req.presetId ?? 'standard-debate',
    harnessVersion: '1.0.0',
    status: 'completed',
    workspaceId: req.workspaceId,
    workspaceName: req.workspaceName,
    workspacePath: req.workspacePath,
    models: req.models,
    attachedSkills: req.attachedSkills,
    enableWebSearch: req.enableWebSearch,
    roundCounter: 2,
    maxRounds: req.maxRounds ?? 4,
    steps: initialSteps,
    activeStep: null,
    turns: [],
    liveEvents: [],
    unavailableMessage: null,
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 1,
    startedAtMs: 1_795_000_000_000,
    stepStartedAtMs: null,
    createdAtMs: 1_795_000_000_000,
    updatedAtMs: 1_795_000_000_000,
    ...overrides,
  };
}

type MockDiscussionTurn = DiscussionSessionResponse['turns'][number];

function makeMockTurn(
  overrides: Partial<MockDiscussionTurn> & Pick<MockDiscussionTurn, 'turnSeq' | 'role' | 'model' | 'text'>,
): MockDiscussionTurn {
  return {
    reasoningSummary: null,
    jobId: `turn-${String(overrides.turnSeq)}`,
    roundIndex: 1,
    stepLabel: null,
    isSteering: false,
    events: [],
    createdAtMs: 1_795_000_000_000 + overrides.turnSeq * 100,
    ...overrides,
  };
}

function makeDiscussionClient(overrides: Partial<DiscussionRoomClient> = {}): DiscussionRoomClient {
  return {
    fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>((preset) =>
      Promise.resolve(makeMockHarness(preset ?? 'standard-debate')),
    ),
    createSession: vi.fn<DiscussionRoomClient['createSession']>((req) =>
      Promise.resolve(makeMockSession(req)),
    ),
    streamSession: vi.fn<DiscussionRoomClient['streamSession']>(() => Promise.resolve()),
    submitIntervention: vi.fn<DiscussionRoomClient['submitIntervention']>(),
    stopSession: vi.fn<DiscussionRoomClient['stopSession']>(),
    getSession: vi.fn<DiscussionRoomClient['getSession']>(),
    ...overrides,
  };
}

function jsonRes(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status });
}

function requestUrl(input: RequestInfo | URL): string {
  return typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
}

function makeProjectWire(
  projectId: string,
  displayName: string,
  hostPath: string,
  createdAtMs = 1_763_000_000_000,
  updatedAtMs = createdAtMs,
): Record<string, unknown> {
  return {
    project_id: projectId,
    display_name: displayName,
    host_path: hostPath,
    created_at_ms: createdAtMs,
    updated_at_ms: updatedAtMs,
    workspace_id: projectId,
  };
}

describe('Codex Desktop 4-column App integration', () => {
  beforeEach(() => {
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
  });

  it('summarizes quotas by limiting window, shares them with Settings, and refreshes on stale reopen', async () => {
    const user = userEvent.setup();
    const fetchImpl = vi.fn<typeof fetch>((input) => {
      if (typeof input !== 'string' || !input.endsWith('/diagnostics/console/cli/quotas')) {
        return Promise.resolve(Response.json({}, { status: 404 }));
      }
      return Promise.resolve(Response.json({
        codex_state: 'available',
        primary: { used_percent: 100, duration_minutes: 300, resets_at_sec: 1_795_200_000 },
        secondary: { used_percent: 27, duration_minutes: 10_080, resets_at_sec: null },
        antigravity: {
          state: 'available',
          windows: [
            { group: 'gemini', duration_minutes: 300, remaining_fraction: 1, resets_at_sec: 0 },
            { group: 'gemini', duration_minutes: 10_080, remaining_fraction: 0.003, resets_at_sec: 1_795_572_307 },
            { group: 'claude_gpt_oss', duration_minutes: 300, remaining_fraction: null, resets_at_sec: 1_795_572_307 },
            { group: 'claude_gpt_oss', duration_minutes: 10_080, remaining_fraction: 0, resets_at_sec: 0 },
          ],
        },
        claude: {
          state: 'available',
          windows: [
            { bucket: 'all_models', duration_minutes: 300, used_percent: 2, resets_at_sec: 1_795_572_307 },
            { bucket: 'all_models', duration_minutes: 10_080, used_percent: 7, resets_at_sec: 1_795_861_885 },
            { bucket: 'fable', duration_minutes: 10_080, used_percent: 14, resets_at_sec: 0 },
          ],
        },
        observed_at_ms: Date.now(),
      }));
    });
    const quotaReads = (): number => fetchImpl.mock.calls.filter(([input]) =>
      typeof input === 'string' && input.endsWith('/diagnostics/console/cli/quotas'),
    ).length;
    const client = new GatewayClient({ fetchImpl });
    installDesktopBridge(createStubBridge());
    render(
      <StrictMode>
        <App client={client} initialCenterView="empty" skipInitialFetch initialProject={TEST_PROJECT} />
      </StrictMode>,
    );
    const navigation = within(screen.getByRole('navigation', { name: '주 메뉴' }));
    const usage = navigation.getByRole('button', { name: 'CLI 사용량' });
    expect(quotaReads()).toBe(0);
    await user.hover(usage);
    const popover = within(navigation.getByRole('region', { name: 'CLI 사용량 상세' }));
    expect((await popover.findByRole('progressbar', { name: 'Antigravity 잔여 사용량' })).getAttribute('aria-valuenow')).toBe('0');
    expect(popover.getByRole('progressbar', { name: 'Codex 잔여 사용량' }).getAttribute('aria-valuenow')).toBe('0');
    expect(popover.getByRole('progressbar', { name: 'Claude Code 잔여 사용량' }).getAttribute('aria-valuenow')).toBe('86');
    expect(popover.queryByTestId('cli-usage-group-gemini')).toBeNull();
    const antigravityGroup = popover.getByTestId('cli-usage-group-antigravity');
    expect(antigravityGroup.textContent).not.toContain('1월 1일');
    expect(antigravityGroup.textContent).not.toContain('갱신 시각 지남');
    const claudeCodeGroup = popover.getByTestId('cli-usage-group-claude');
    expect(claudeCodeGroup.textContent).not.toContain('1월 1일');
    expect(claudeCodeGroup.textContent).not.toContain('갱신 시각 지남');
    await user.click(within(claudeCodeGroup).getByText('Claude Code', { exact: true }));
    expect(popover.getByTestId('cli-usage-window-claude:all_models:300').textContent).toContain('5시간');
    expect(popover.getByTestId('cli-usage-window-claude:all_models:10080').textContent).toContain('7일 (전체)');
    expect(popover.getByTestId('cli-usage-window-claude:fable:10080').textContent).toContain('7일 (Fable)');
    await user.click(within(antigravityGroup).getByText('Antigravity', { exact: true }));
    const geminiShort = popover.getByTestId('cli-usage-window-gemini:300');
    expect(geminiShort.textContent).toContain('Gemini 5시간');
    expect(geminiShort.querySelector('time')).toBeNull();
    const geminiWeekly = popover.getByTestId('cli-usage-window-gemini:10080');
    expect(geminiWeekly.textContent).toContain('Gemini 7일');
    expect(geminiWeekly.querySelector('time')?.getAttribute('datetime')).toBe('2026-11-25T02:05:07.000Z');
    expect(geminiWeekly.querySelector('time')?.textContent).toMatch(/\d{1,2}월 \d{1,2}일 \d{2}:\d{2} 갱신/);
    const claudeWeekly = popover.getByTestId('cli-usage-window-claude_gpt_oss:10080');
    expect(claudeWeekly.textContent).toContain('Claude 7일');
    expect(claudeWeekly.querySelector('time')).toBeNull();
    await user.unhover(usage);
    expect(usage.getAttribute('aria-expanded')).toBe('false');
    await user.click(navigation.getByRole('button', { name: '설정' }));
    await user.click(screen.getByRole('tab', { name: 'CLI 엔진 · 사용량' }));
    const settings = within(screen.getByRole('region', { name: '설정과 데몬 로그' }));
    const settingsPanel = within(settings.getByTestId('cli-usage-panel'));
    expect(settingsPanel.getByRole('progressbar', { name: 'Antigravity Gemini 5시간 잔여 사용량' }).getAttribute('aria-valuenow')).toBe('100');
    const disabled = settingsPanel.getByTestId('cli-usage-window-claude_gpt_oss:300');
    expect(disabled.textContent).toContain('적용 안 됨');
    expect(disabled.querySelector('time')).toBeNull();
    expect(quotaReads()).toBe(1);

    await user.click(settingsPanel.getByRole('button', { name: '사용량 새로고침' }));
    await waitFor(() => {
      expect(settingsPanel.getByRole<HTMLButtonElement>('button', { name: '사용량 새로고침' }).disabled).toBe(false);
    });
    expect(quotaReads()).toBe(2);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000);
    usage.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => { expect(quotaReads()).toBe(3); });
    expect(await navigation.findByRole('progressbar', { name: 'Antigravity 잔여 사용량' })).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(navigation.queryByRole('region', { name: 'CLI 사용량 상세' })).toBeNull();
  });

  it('shows and copies confirmed turns after a partial discussion without inventing a conclusion or retrying', async () => {
    const user = userEvent.setup();
    const createSession = vi.fn((req: CreateDiscussionSessionRequest): Promise<DiscussionSessionResponse> =>
      Promise.resolve(
        makeMockSession(req, {
          status: 'partial',
          unavailableMessage: '두 번째 모델 응답을 확인하지 못했습니다.',
          turns: [
            makeMockTurn({
              turnSeq: 1,
              role: 'a',
              model: req.models.a.id,
              text: '첫 번째 의견',
              jobId: 'discussion-turn-1',
              stepLabel: 'A 초안',
            }),
          ],
        }),
      ),
    );
    const discussionClient = makeDiscussionClient({ createSession });

    render(<DiscussionRoom active discussionClient={discussionClient} />);
    await user.click(screen.getByRole('button', { name: /^참가자 A 모델/ }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Gemini 4 Carbon' }));
    await user.type(screen.getByLabelText('공통 목표'), '원자료를 어떻게 비교할까?');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));
    expect((await screen.findByRole('alert')).textContent).toContain('두 번째 모델 응답을 확인하지 못했습니다.');
    expect(screen.getByText('첫 번째 의견')).toBeTruthy();
    expect(screen.queryByRole('region', { name: '토론 결론' })).toBeNull();
    expect(createSession).toHaveBeenCalledTimes(1);
    expect(createSession.mock.calls[0]?.[0].models.a.id).toBe('gemini-4-carbon');
    expect(screen.queryByRole('button', { name: '토론 기록 복사' })).toBeNull();
    await user.click(screen.getByTestId('discussion-turn-copy-button'));
    expect(await navigator.clipboard.readText()).toContain('첫 번째 의견');
  });

  it('supports presets, Ultra/Extra effects, skills, mid-run intervention, explicit stop vs tab detach without cancelling server session', async () => {
    const user = userEvent.setup();
    let capturedStreamSignal: AbortSignal | undefined;
    let activeSession: DiscussionSessionResponse | null = null;
    let emitFrame: ((frame: DiscussionStreamFrame) => void) | undefined;
    let resolveStream: (() => void) | undefined;

    const fetchHarness = vi.fn((preset?: string | null) =>
      Promise.resolve(makeMockHarness(preset ?? 'standard-debate')),
    );
    const createSession = vi.fn((req: CreateDiscussionSessionRequest): Promise<DiscussionSessionResponse> => {
      activeSession = makeMockSession(req, {
        sessionId: 'session-live-1',
        status: 'running',
        activeStep: {
          stepIndex: 1,
          role: 'b',
          model: req.models.b.id,
          label: 'B 초안',
          title: '참가자 B 초안',
          round: 1,
        },
        turns: [
          makeMockTurn({
            turnSeq: 1,
            role: 'a',
            model: req.models.a.id,
            text: '참가자 A 실시간 첫 발언',
            jobId: `live-turn-${req.requestId ?? '1'}`,
            stepLabel: 'A 초안',
          }),
        ],
      });
      return Promise.resolve(activeSession);
    });
    const streamSession = vi.fn(
      (
        _sessionId: string,
        onFrame: (frame: DiscussionStreamFrame) => void,
        signal?: AbortSignal,
      ) => {
        capturedStreamSignal = signal;
        emitFrame = onFrame;
        return new Promise<void>((resolve) => {
          resolveStream = resolve;
          signal?.addEventListener('abort', () => resolve(), { once: true });
        });
      },
    );
    const submitIntervention = vi.fn((_sessionId: string, text: string): Promise<DiscussionSessionResponse> => {
      if (activeSession === null) {
        throw new Error('missing active session');
      }
      const nextTurnSeq = activeSession.turns.length + 1;
      const wasStopped = activeSession.status !== 'running';
      const priorStepCount = activeSession.steps.length;
      const followupSteps = wasStopped
        ? makeMockHarness(activeSession.presetId).humanFollowupSteps.map((s, idx) => ({
            stepIndex: priorStepCount + idx,
            round: 3,
            role: s.role,
            opening: false,
            convergenceGate: s.convergenceGate,
            isSteering: false,
            shortLabel: s.shortLabel,
            title: s.title,
            instruction: s.instruction,
            status: 'pending' as const,
          }))
        : [];
      activeSession = {
        ...activeSession,
        status: 'running',
        stoppedByUser: false,
        unavailableMessage: null,
        pendingInterventionsCount: wasStopped ? 0 : activeSession.pendingInterventionsCount + 1,
        steps: [...activeSession.steps, ...followupSteps],
        activeStep: {
          stepIndex: 0,
          role: 'moderator',
          model: activeSession.models.moderator.id,
          label: '중재 반영',
          title: '중재자 개입 반영',
          round: 3,
        },
        turns: [
          ...activeSession.turns,
          makeMockTurn({
            turnSeq: nextTurnSeq,
            role: 'human',
            model: '사용자 중재',
            text,
            jobId: `human-${String(nextTurnSeq)}`,
            roundIndex: activeSession.roundCounter,
            isSteering: true,
          }),
        ],
        revision: activeSession.revision + 1,
      };
      return Promise.resolve(activeSession);
    });
    const stopSession = vi.fn((): Promise<DiscussionSessionResponse> => {
      if (activeSession === null) {
        throw new Error('missing active session');
      }
      activeSession = {
        ...activeSession,
        status: 'partial',
        activeStep: null,
        stoppedByUser: true,
        unavailableMessage: '사용자가 토론을 중지했어요.',
        revision: activeSession.revision + 1,
      };
      resolveStream?.();
      return Promise.resolve(activeSession);
    });

    const debateSkills: readonly WorkspaceSkillView[] = [
      {
        id: 'codex-heterarchy',
        name: 'Codex Heterarchy',
        description: '다극 모델 협업 및 합의 규칙',
        scope: 'workspace',
        relativePath: 'codex-heterarchy/SKILL.md',
      },
    ];
    const controllerRef = { current: null as DiscussionRoomHandle | null };
    const onSessionChange = vi.fn<(snapshot: DiscussionSessionSnapshot) => void>();
    const { rerender } = render(
      <DiscussionRoom
        active
        newSessionNonce={0}
        controllerRef={controllerRef}
        onSessionChange={onSessionChange}
        skills={debateSkills}
        discussionClient={makeDiscussionClient({
          fetchHarness,
          createSession,
          streamSession,
          submitIntervention,
          stopSession,
        })}
      />,
    );
    expect(screen.getByTestId('discussion-stage-container').getAttribute('data-centered')).toBe('true');
    expect(screen.getByTestId('discussion-triad-stage')).toBeTruthy();

    // Switch preset cleanly via Gateway/Orchestration harness query
    const archBtn = await screen.findByTestId('discussion-preset-architecture-critique');
    await user.click(archBtn);
    await waitFor(() => {
      expect(fetchHarness).toHaveBeenCalledWith('architecture-critique', expect.any(AbortSignal));
    });

    // Seat A is expanded by default: change its reasoning effort to Low
    await user.selectOptions(screen.getByTestId('discussion-seat-effect-select-a'), 'low');

    // Expand Seat B accordion and select Gemini 4 Neon (defaults to Extra High)
    await user.click(screen.getByTestId('discussion-seat-toggle-b'));
    await user.click(screen.getByRole('button', { name: /^참가자 B 모델/ }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Gemini 4 Neon' }));
    expect(screen.getByTestId<HTMLSelectElement>('discussion-seat-effect-select-b').value).toBe('extra');
    expect(screen.getByTestId('discussion-seat-b').getAttribute('data-extra')).toBe('true');

    // Expand Moderator accordion and select Ultra reasoning effort
    await user.click(screen.getByTestId('discussion-seat-toggle-moderator'));
    await user.selectOptions(screen.getByTestId('discussion-seat-effect-select-moderator'), 'ultra');
    expect(screen.getByTestId('discussion-seat-moderator').getAttribute('data-ultra')).toBe('true');

    // Attach a skill via the Skills button popover
    await user.click(screen.getByTestId('discussion-skill-picker-button'));
    const skillPopover = screen.getByTestId('discussion-skill-popover');
    await user.click(within(skillPopover).getByRole('button', { name: /codex-heterarchy/ }));
    expect(screen.getByTestId('discussion-attached-skills').textContent).toContain('$codex-heterarchy');

    await user.type(screen.getByLabelText('공통 목표'), '하네스 벤치마킹 우선순위를 토론해줘');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));

    expect(createSession).toHaveBeenCalledTimes(1);
    expect(createSession.mock.calls[0]?.[0].presetId).toBe('architecture-critique');
    expect(createSession.mock.calls[0]?.[0].models.a.effect).toBe('low');
    expect(createSession.mock.calls[0]?.[0].models.moderator.effect).toBe('ultra');
    expect(createSession.mock.calls[0]?.[0].models.b.effect).toBe('extra');
    expect(createSession.mock.calls[0]?.[0].attachedSkills).toEqual(['codex-heterarchy']);

    // Smoothly transitioned into full-width Debate Arena with live SSE attached
    expect(await screen.findByTestId('discussion-arena-view')).toBeTruthy();
    expect(screen.queryByTestId('discussion-intervention-bar')).toBeNull();
    expect(screen.getByTestId('discussion-arena-moderator-rostrum')).toBeTruthy();
    expect(screen.getByText('참가자 A 실시간 첫 발언')).toBeTruthy();
    expect(streamSession).toHaveBeenCalledTimes(1);

    // Switching away ("새 토론") detaches viewer SSE WITHOUT calling stopSession
    const firstStreamSignal = capturedStreamSignal;
    rerender(
      <DiscussionRoom
        active
        newSessionNonce={1}
        controllerRef={controllerRef}
        onSessionChange={onSessionChange}
        skills={debateSkills}
        discussionClient={makeDiscussionClient({
          fetchHarness,
          createSession,
          streamSession,
          submitIntervention,
          stopSession,
        })}
      />,
    );
    expect(firstStreamSignal?.aborted).toBe(true);
    expect(stopSession).not.toHaveBeenCalled();

    // Switching back restores session and re-attaches SSE cleanly
    const lastSnapshot = onSessionChange.mock.calls.at(-1)?.[0];
    if (lastSnapshot === undefined) {
      throw new Error('expected published discussion snapshot');
    }
    controllerRef.current?.restoreSession(lastSnapshot);
    await waitFor(() => {
      expect(streamSession).toHaveBeenCalledTimes(2);
    });
    expect(emitFrame).toBeTypeOf('function');

    // Live human intervention mid-discussion via docked '토론에 개입하기' box
    await user.type(screen.getByLabelText('직접 중재 입력'), '유지보수성 기준으로 방향 잡아줘');
    await user.click(screen.getByRole('button', { name: '중재자에게 전달' }));
    await waitFor(() => {
      expect(screen.getByTestId('discussion-human-turn').textContent).toContain('유지보수성 기준으로 방향 잡아줘');
    });
    expect(submitIntervention).toHaveBeenCalledWith(
      'session-live-1',
      '유지보수성 기준으로 방향 잡아줘',
      undefined,
      expect.any(String),
    );

    // Explicit Stop discussion calls stopSession and renders stopped banner
    await user.click(screen.getByRole('button', { name: '토론 중지' }));
    await waitFor(() => {
      expect(screen.getByTestId('discussion-stopped-banner').textContent).toContain('완료된 발언 2개');
    });
    expect(stopSession).toHaveBeenCalledTimes(1);
    expect(capturedStreamSignal?.aborted).toBe(true);

    // Post-stop human intervention submits directly via docked box and resumes Orchestration follow-up stream
    await user.type(screen.getByLabelText('직접 중재 입력'), 'A 관점으로 좁혀서 이어가줘');
    await user.click(screen.getByRole('button', { name: '개입 후 이어가기' }));
    await waitFor(() => {
      expect(submitIntervention).toHaveBeenCalledTimes(2);
      expect(streamSession).toHaveBeenCalledTimes(3);
    });
  });

  it('lists started discussions under their project in ProjectSidebar and restores the Arena on click', async () => {
    const user = userEvent.setup();
    const client = new GatewayClient({
      fetchImpl: () => Promise.resolve(new Response('{}', { status: 404 })),
    });
    const streamGate: { resolve: (() => void) | null } = { resolve: null };
    let storedSession: DiscussionSessionResponse | null = null;
    vi.spyOn(client, 'getDiscussionHarnessTemplate').mockImplementation((preset) =>
      Promise.resolve(makeMockHarness(preset ?? 'standard-debate')),
    );
    vi.spyOn(client, 'listDiscussions').mockResolvedValue({ sessions: [] });
    vi.spyOn(client, 'createDiscussion').mockImplementation((req) => {
      storedSession = makeMockSession(req, {
        sessionId: 'disc-sidebar-1',
        status: 'running',
        activeStep: {
          stepIndex: 0,
          role: 'a',
          model: req.models.a.id,
          label: 'A 초안',
          title: '참가자 A 초안',
          round: 1,
        },
        turns: [],
      });
      return Promise.resolve(storedSession);
    });
    vi.spyOn(client, 'streamDiscussion').mockImplementation(async (_sessionId, onFrame) => {
      await new Promise<void>((resolve) => {
        streamGate.resolve = resolve;
      });
      if (storedSession === null) {
        return;
      }
      storedSession = {
        ...storedSession,
        status: 'completed',
        activeStep: null,
        turns: [
          makeMockTurn({
            turnSeq: 1,
            role: 'moderator',
            model: storedSession.models.moderator.id,
            text: '실제 분석 응답 #6',
            jobId: 'turn-6',
            roundIndex: 2,
            stepLabel: '판정/결론',
          }),
        ],
        revision: 6,
      };
      onFrame({ kind: 'snapshot', session: storedSession });
      onFrame({
        kind: 'done',
        done: { sessionId: storedSession.sessionId, revision: 6, status: 'completed' },
      });
    });
    vi.spyOn(client, 'getDiscussion').mockImplementation(() => {
      if (storedSession === null) {
        return Promise.reject(new Error('missing session'));
      }
      return Promise.resolve(storedSession);
    });

    installDesktopBridge(createStubBridge());
    render(
      <App
        client={client}
        initialCenterView="discussion"
        skipInitialFetch={true} initialProject={TEST_PROJECT}
      />,
    );

    // Start a discussion under the selected project (TEST_PROJECT)
    const room = screen.getByRole('region', { name: '모델 토론' });
    await user.type(
      within(room).getByLabelText('공통 목표'),
      'oh-my-hermes 하네스를 우리 프로젝트에 어떻게 통합할지 논의해줘',
    );
    await user.click(within(room).getByRole('button', { name: '토론 시작' }));

    // Discussion immediately appears underneath the project in ProjectSidebar as running
    const sidebar = screen.getByRole('complementary', { name: '프로젝트와 최근 스레드' });
    await waitFor(() => {
      const runningRows = within(sidebar).getAllByRole('button', {
        name: /oh-my-hermes 하네스를 우리 프로젝트에/,
      });
      expect(runningRows.length).toBeGreaterThanOrEqual(1);
      expect(runningRows[0]?.textContent).toContain('진행 중');
    });

    // Complete all turns while the wall clock reads 2.5 hours earlier, so the completion snapshot
    // carries an old `updatedAtMs`. The row must age from that timestamp against the sidebar's own
    // minute clock (a snapshot string computed "now" would read 방금) and follow a locale switch.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() - 150 * 60 * 1000);
    try {
      streamGate.resolve?.();
      const completedRow = (): HTMLElement | undefined =>
        within(sidebar).getAllByRole('button', { name: /oh-my-hermes 하네스를 우리 프로젝트에/ })[0];
      await waitFor(() => {
        expect(within(room).getByText('실제 분석 응답 #6')).toBeTruthy();
        expect(completedRow()?.textContent).not.toContain('진행 중');
        expect(completedRow()?.textContent).toContain('2시간');
      });
      await act(async () => {
        await i18n.changeLanguage('en');
      });
      expect(completedRow()?.textContent).toContain('2h');
      await act(async () => {
        await i18n.changeLanguage('ko');
      });
    } finally {
      vi.useRealTimers();
    }

    // Navigate away to Chat via rail, then return to Discussion sidebar and restore the Arena on click
    await user.click(screen.getByRole('button', { name: '대화' }));
    expect(screen.getByTestId('discussion-stage-container').hidden).toBe(true);

    await user.click(screen.getByRole('button', { name: '토론' }));
    const projectDiscussionRow = within(sidebar).getAllByRole('button', {
      name: /oh-my-hermes 하네스를 우리 프로젝트에/,
    })[0];
    expect(projectDiscussionRow).toBeDefined();
    if (projectDiscussionRow !== undefined) {
      await user.click(projectDiscussionRow);
    }

    const restoredRoom = screen.getByTestId('discussion-stage-container');
    expect(restoredRoom.hidden).toBe(false);
    expect(within(restoredRoom).getByText('실제 분석 응답 #6')).toBeTruthy();
  });

  it('keeps local navigation and native pickDirectory responsive when Gateway https://gateway.example.com is offline', async () => {
    const user = userEvent.setup();
    const offlineFetch: typeof fetch = vi.fn(() =>
      Promise.reject(new TypeError('connect ECONNREFUSED https://gateway.example.com')),
    );
    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: offlineFetch,
    });
    const bridge = createStubBridge('/workspace/herterarchy/heterarchy-page');

    installDesktopBridge(bridge);
    const { container } = render(
      <App
        client={client}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/게이트웨이\(https:\/\/gateway\.example\.com\) 연결 끊김/)).not.toBeNull();
    });

    // Local + 프로젝트 만들기 modal works offline and calls native pickDirectory
    await user.click(screen.getByRole('button', { name: '프로젝트 만들기' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '폴더 선택' }));
    expect(bridge.pickDirectory).toHaveBeenCalledTimes(1);
    expect(
      within(dialog).getByDisplayValue('/workspace/herterarchy/heterarchy-page'),
    ).not.toBeNull();
    expect(
      within(dialog).queryByText('/workspace/herterarchy/heterarchy-page'),
    ).toBeNull();

    // Registration needs the gateway: offline it is refused, the dialog stays open and no project appears.
    await user.click(within(dialog).getByRole('button', { name: '프로젝트 만들기' }));
    expect(
      await within(dialog).findByText(
        '게이트웨이에 연결되지 않아 프로젝트를 등록할 수 없습니다. 연결을 확인한 뒤 다시 시도하세요.',
      ),
    ).not.toBeNull();
    expect(screen.queryAllByTestId(/^select-project-/)).toHaveLength(0);
    // Offline at startup the list is reported unread, not left loading.
    expect(screen.getAllByText('프로젝트 목록을 불러오지 못했습니다').length).toBeGreaterThan(0);

    expect(EMOJI_PATTERN.test(container.textContent)).toBe(false);
  });

  it('distinguishes usable vs quota-exhausted models in DiscussionRoom and replaces blocked seats in one click', async () => {
    const user = userEvent.setup();
    const discussionClient = makeDiscussionClient();

    render(
      <DiscussionRoom
        active={true}
        quotaUsage={{
          busy: false,
          error: null,
          refresh: () => undefined,
          data: {
            codexState: 'available',
            primary: { usedPercent: 100, durationMinutes: 10_080, resetsAtSec: 1_795_668_966 },
            secondary: null,
            antigravity: {
              state: 'available',
              windows: [
                { group: 'gemini', durationMinutes: 300, remainingFraction: 0.85, resetsAtSec: 1_795_275_085 },
                { group: 'claude_gpt_oss', durationMinutes: 10_080, remainingFraction: 0, resetsAtSec: 1_795_595_809 },
              ],
            },
            claude: {
              state: 'available',
              windows: [
                { bucket: 'all_models', durationMinutes: 300, usedPercent: 2, resetsAtSec: 1_795_275_085 },
                { bucket: 'fable', durationMinutes: 10_080, usedPercent: 100, resetsAtSec: 1_795_595_809 },
              ],
            },
            observedAtMs: 1_795_265_448_653,
          },
        }}
        discussionClient={discussionClient}
      />,
    );

    expect(screen.getByTestId('discussion-quota-chip-codex').getAttribute('data-usable')).toBe('false');
    expect(screen.getByTestId('discussion-quota-chip-codex').textContent).toContain('한도 소진');
    expect(screen.getByTestId('discussion-quota-chip-antigravity').getAttribute('data-usable')).toBe('true');
    expect(screen.getByTestId('discussion-quota-chip-antigravity').textContent).toContain('잔여 85% (Claude 소진)');
    expect(screen.getByTestId('discussion-quota-chip-claude').getAttribute('data-usable')).toBe('true');
    expect(screen.getByTestId('discussion-quota-chip-claude').textContent).toContain('잔여 98% (Fable 소진)');
    expect(screen.queryByTestId('discussion-quota-chip-gemini')).toBeNull();

    // Default seats are Codex -> blocked warning shown & start button disabled even after typing goal
    expect(screen.getByTestId('discussion-seat-blocked-a').textContent).toContain('Codex 한도가 소진되었어요');
    await user.type(screen.getByLabelText('공통 목표'), '가용 모델로 토론 진행');
    const startBtn = screen.getByRole<HTMLButtonElement>('button', { name: '토론 시작' });
    expect(startBtn.disabled).toBe(true);

    // Opening model dropdown cleanly separates available vs unavailable models
    await user.click(screen.getByRole('button', { name: /참가자 A 모델/ }));
    const unavailableGroup = screen.getByTestId('discussion-model-picker-unavailable-group');
    expect(unavailableGroup.textContent).toContain('Claude Opus 5.5 (AGY)');
    expect(unavailableGroup.textContent).toContain('Claude Fable 5.2');
    expect(unavailableGroup.textContent).toContain('GPT-6.2 Sol');
    await user.keyboard('{Escape}');

    // One-click replacement swaps all exhausted Codex seats to distinct usable Gemini models
    await user.click(screen.getByTestId('discussion-auto-replace-blocked-btn'));
    expect(screen.queryByTestId('discussion-seat-blocked-a')).toBeNull();
    expect(screen.queryByTestId('discussion-seat-blocked-b')).toBeNull();
    expect(screen.queryByTestId('discussion-seat-blocked-moderator')).toBeNull();
    expect(startBtn.disabled).toBe(false);
  });

  it('hydrates persisted Console Projects on bootstrap and persists newly created projects via Gateway', async () => {
    const user = userEvent.setup();
    const persistedProjects = [
      makeProjectWire('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'persisted-repo', '/Users/dev/persisted-repo'),
    ];
    let upsertCalls = 0;

    const gatewayFetch: typeof fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);
      const method = init?.method ?? 'GET';
      if (url.endsWith('/healthz')) return Promise.resolve(jsonRes({ status: 'alive', request_id: 'req-health' }));
      if (url.endsWith('/diagnostics/console/projects') && method === 'GET') {
        return Promise.resolve(jsonRes({ projects: persistedProjects }));
      }
      if (url.endsWith('/diagnostics/console/projects') && method === 'POST') {
        upsertCalls += 1;
        const parsed: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : '{}');
        const bodyRec = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed : {};
        const displayName = 'display_name' in bodyRec && typeof bodyRec.display_name === 'string' ? bodyRec.display_name : 'new-proj';
        const hostPath = 'host_path' in bodyRec && typeof bodyRec.host_path === 'string' ? bodyRec.host_path : '/Users/dev/new-proj';
        const projectId = 'project_id' in bodyRec && typeof bodyRec.project_id === 'string' ? bodyRec.project_id : 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
        return Promise.resolve(jsonRes({
          projects: [makeProjectWire(projectId, displayName, hostPath, 1_763_000_001_000), ...persistedProjects],
        }));
      }
      return Promise.resolve(jsonRes({}, 404));
    });

    const client = new GatewayClient({ baseUrl: 'https://gateway.example.com', fetchImpl: gatewayFetch });
    render(<App client={client} />);

    expect(screen.queryByLabelText('프롬프트 입력')).toBeNull();
    await user.click(await screen.findByTestId('open-workspace-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));
    expect(await screen.findByTestId('project-home-view')).toBeTruthy();
    expect(screen.getByTestId('project-home-dashboard-header').textContent).toContain('persisted-repo');

    await user.click(screen.getByTestId('rail-launcher-btn'));
    await user.click(screen.getByRole('button', { name: '워크스페이스 등록' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('로컬 폴더 경로'), '/Users/dev/saved-debate-app');
    await user.click(within(dialog).getByRole('button', { name: '프로젝트 만들기' }));

    await waitFor(() => {
      expect(upsertCalls).toBe(1);
      expect(screen.getByTestId('project-home-dashboard-header').textContent).toContain('saved-debate-app');
    });
  });

  it('falls back to unscoped global skills without error banner when active workspace is absent from Forge inventory', async () => {
    const user = userEvent.setup();
    const orphanWorkspaceId = '99999999-9999-4999-8999-999999999999';
    const skillRequests: string[] = [];

    const gatewayFetch: typeof fetch = vi.fn((input: RequestInfo | URL) => {
      const url = requestUrl(input);
      if (url.endsWith('/healthz')) return Promise.resolve(jsonRes({ status: 'alive', request_id: 'req-health' }));
      if (url.endsWith('/diagnostics/console/projects')) {
        return Promise.resolve(jsonRes({ projects: [makeProjectWire(orphanWorkspaceId, 'orphan', '/Users/dev/orphan', 1)] }));
      }
      if (url.includes('/mixed/workspace-skills')) {
        skillRequests.push(url);
        if (url.includes(`workspaceId=${orphanWorkspaceId}`)) {
          return Promise.resolve(jsonRes({ detail: 'Requested Workspace was not found in Forge inventory' }, 404));
        }
        return Promise.resolve(jsonRes({
          workspaceId: null,
          skills: [{ name: 'codegraph-operator', description: 'Global skill loaded via fallback', scope: 'global', relativeId: 'codegraph-operator' }],
          truncated: false,
        }));
      }
      return Promise.resolve(jsonRes({}, 404));
    });

    const client = new GatewayClient({ baseUrl: 'https://gateway.example.com', fetchImpl: gatewayFetch });
    rememberSelectedProject(orphanWorkspaceId);
    render(
      <App client={client} initialCenterView="skills" />,
    );

    await waitFor(() => {
      expect(skillRequests.some((u) => u.includes(`workspaceId=${orphanWorkspaceId}`))).toBe(true);
      expect(skillRequests.some((u) => u.endsWith('/mixed/workspace-skills'))).toBe(true);
    });
    expect(screen.queryByText(/Requested Workspace was not found in Forge inventory/i)).toBeNull();
    await user.click(screen.getByRole('button', { name: '스킬' }));
    expect(screen.queryByText(/Requested Workspace was not found in Forge inventory/i)).toBeNull();
  });
});
