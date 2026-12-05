import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  parseAssignmentId,
  parseDagRevision,
  parseGoalId,
  parseNodeId,
  parseSnapshotId,
  parseWorkspaceId,
} from '../../src/shared/ids';
import type {
  DesktopAppInfo,
  HeterarchyDesktopBridge,
  TerminalCapabilityStatus,
} from '../../src/shared/ipc';
import App from '../../src/renderer/App';
import { i18n } from '../../src/renderer/i18n';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type {
  ConsoleChatLiveEvent,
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
import type { ActiveThreadView, DagStateView, WorkspaceSkillView } from '../../src/renderer/components/types/uiModels';
import { RealtimeSyncStore } from '../../src/renderer/stores/realtimeSyncStore';
import { StreamBufferStore } from '../../src/renderer/stores/streamBufferStore';

const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

function createStubBridge(pickedPath: string | null = '/Users/dev/demo-repo'): HeterarchyDesktopBridge {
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

  it('keeps the DAG studio empty when Gateway has reported no execution', async () => {
    const user = userEvent.setup();
    const client = new GatewayClient({
      fetchImpl: () => Promise.resolve(new Response('{}', { status: 503 })),
    });
    render(<App desktopBridge={createStubBridge()} client={client} initialCenterView="empty" />);
    await user.click(screen.getByTestId('header-toggle-dag-studio'));
    const studio = screen.getByTestId('dag-studio-canvas-view');
    expect(studio.textContent).not.toContain('Forge Worktree Isolation & Axios Transport Pipeline');
    expect(studio.textContent).not.toContain('[CATCH-UP');
    expect(within(studio).queryByTestId('dag-shutdown-button')).toBeNull();
  });

  it('keeps DAG and Swarm model modes separate across Composer and Studio', async () => {
    const user = userEvent.setup();
    render(<App desktopBridge={createStubBridge()} initialCenterView="empty" skipInitialFetch />);

    const executionBar = within(screen.getByTestId('composer-execution-mode-bar'));
    const swarmSwitch = executionBar.getByRole('button', { name: 'Swarm 모드' });
    expect(executionBar.queryByRole('group', { name: /다음 실행 모델 모드/ })).toBeNull();
    await user.click(executionBar.getByRole('button', { name: 'DAG 모드' }));
    const dag = executionBar.getByRole('group', { name: 'DAG 다음 실행 모델 모드' });
    expect(dag.parentElement?.previousElementSibling).toBe(swarmSwitch.parentElement);
    await user.click(within(dag).getByRole('button', { name: 'Claude 전용' }));
    expect(within(dag).getByRole('button', { name: 'Claude 전용' }).getAttribute('aria-pressed')).toBe('true');

    await user.click(swarmSwitch);
    const swarm = executionBar.getByRole('group', { name: 'Swarm 다음 실행 모델 모드' });
    expect(swarm.parentElement?.previousElementSibling).toBe(swarmSwitch.parentElement);
    const stage = screen.getByTestId('swarm-collaboration-stage');
    const firstRunner = stage.querySelector('[data-swarm-runner]');
    await user.click(swarmSwitch);
    expect(screen.getByTestId('swarm-collaboration-stage')).toBe(stage);
    expect(within(swarm).getByRole('button', { name: '혼합' }).getAttribute('aria-pressed')).toBe('true');
    expect(stage.querySelectorAll('[data-swarm-agent-icon="mixed"]')).toHaveLength(6);
    await user.click(within(swarm).getByRole('button', { name: 'GPT 전용' }));
    expect(within(stage).getByText('GPT Swarm')).toBeTruthy();
    expect(stage.querySelectorAll('[data-swarm-agent-icon="gpt"]')).toHaveLength(6);
    await user.click(screen.getByTestId('composer-excluded-models-toggle'));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '모델 제외 Gemini 4 Hydrogen' }).disabled).toBe(true);
    await user.click(screen.getByTestId('composer-excluded-models-toggle'));

    for (const { button, theme, title } of [
      { button: 'Gemini 전용', theme: 'gemini', title: 'Gemini Swarm' },
      { button: 'Claude 전용', theme: 'claude', title: 'Claude Swarm' },
      { button: '혼합', theme: 'mixed', title: 'Swarm' },
    ]) {
      await user.click(within(swarm).getByRole('button', { name: button }));
      expect(stage.getAttribute('data-swarm-theme')).toBe(theme);
      expect(stage.closest('form')?.getAttribute('data-swarm-theme')).toBe(theme);
      expect(within(stage).getByText(title)).toBeTruthy();
      expect(stage.querySelectorAll('[data-swarm-agent-icon="' + theme + '"]')).toHaveLength(6);
      expect(stage.querySelector('[data-swarm-runner]')).toBe(firstRunner);
    }

    await user.click(within(swarm).getByRole('button', { name: 'Gemini 전용' }));
    await user.click(screen.getByTestId('header-toggle-swarm-studio'));
    const swarmStudio = within(screen.getByTestId('swarm-studio-canvas-view'));
    expect(swarmStudio.getByTestId('swarm-studio-empty-state')).toBeTruthy();
    expect(swarmStudio.queryByTestId('swarm-collaboration-stage')).toBeNull();
    expect(swarmStudio.queryByTestId('swarm-studio-agent-config-bar')).toBeNull();

    await user.click(screen.getByTestId('header-toggle-dag-studio'));
    const studio = screen.getByTestId('dag-studio-canvas-view');
    expect(within(studio).queryByRole('group', { name: 'DAG 다음 실행 모델 모드' })).toBeNull();
    expect(within(studio).queryByTestId('dag-studio-agent-config-bar')).toBeNull();

    // Returning to conversation preserves independent DAG ('Claude 전용') and Swarm ('Gemini 전용') modes in FloatingComposer
    await user.click(within(studio).getByRole('button', { name: '대화 스레드로 돌아가기' }));
    const restoredDagGroup = screen.getByRole('group', { name: 'DAG 다음 실행 모델 모드' });
    expect(within(restoredDagGroup).getByRole('button', { name: 'Claude 전용' }).getAttribute('aria-pressed')).toBe('true');
    await user.click(within(restoredDagGroup).getByRole('button', { name: '혼합' }));
    const mixed = within(restoredDagGroup).getByRole('button', { name: '혼합' });
    expect(mixed.querySelectorAll('.execution-model-icon-pop svg')).toHaveLength(3);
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
    render(
      <StrictMode>
        <App desktopBridge={createStubBridge()} client={client} initialCenterView="empty" skipInitialFetch />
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
    await user.click(screen.getByRole('tab', { name: '일반' }));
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

  it('keeps the composer usable when the running Gateway predates quota support', async () => {
    const user = userEvent.setup();
    const client = new GatewayClient({
      fetchImpl: () => Promise.resolve(Response.json({ detail: 'Not Found' }, { status: 404 })),
    });
    render(<App desktopBridge={createStubBridge()} client={client} initialCenterView="empty" skipInitialFetch />);
    await user.click(screen.getByRole('button', { name: 'DAG 모드' }));
    await user.hover(screen.getByRole('button', { name: 'CLI 사용량' }));
    const panel = screen.getByRole('region', { name: 'CLI 사용량 상세' });
    expect(await within(panel).findByText('Gateway 업데이트 필요')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Claude 전용' }));
    expect(screen.getByRole('button', { name: 'Claude 전용' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('opens 토론실 from the icon rail and keeps a draft when navigating away', async () => {
    const user = userEvent.setup();
    render(<App desktopBridge={createStubBridge()} initialCenterView="empty" skipInitialFetch={true} />);
    const navigation = screen.getByRole('navigation', { name: '주 메뉴' });
    const roomButton = within(navigation).getByRole('button', { name: '토론실' });
    await user.click(roomButton);
    expect(roomButton.getAttribute('aria-current')).toBe('page');
    const room = screen.getByRole('region', { name: '모델 토론' });
    const participant = within(room).getByRole('button', { name: '참가자 A 모델 · GPT-6.2 Sol' });
    expect(within(room).getByTestId('discussion-seat-toggle-moderator')).toBeTruthy();
    expect(within(room).getByTestId('discussion-seat-toggle-b')).toBeTruthy();
    participant.focus();
    await user.keyboard('{Enter}');
    const menu = await screen.findByRole('menu', { name: '참가자 A 모델 · GPT-6.2 Sol' });
    expect(within(menu).getByRole('group', { name: 'GPT' })).toBeTruthy();
    expect(within(menu).getByRole('group', { name: 'Gemini' })).toBeTruthy();
    expect(within(menu).getByRole('group', { name: 'Claude' })).toBeTruthy();
    expect(within(menu).getByRole('menuitemradio', { name: 'GPT-6.2 Sol' }).getAttribute('aria-checked')).toBe('true');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(participant);
    await user.click(participant);
    await user.click(await screen.findByRole('menuitemradio', { name: 'Gemini 4 Carbon' }));
    expect(within(room).getByRole('button', { name: '참가자 A 모델 · Gemini 4 Carbon' })).toBeTruthy();
    await user.type(within(room).getByLabelText('공통 목표'), '첫 작업을 5분 안에 하려면?');
    await user.click(within(navigation).getByRole('button', { name: '새 채팅' }));
    expect(screen.queryByRole('region', { name: '모델 토론' })).toBeNull();
    await user.click(roomButton);
    expect(screen.getByLabelText<HTMLTextAreaElement>('공통 목표').value).toBe('첫 작업을 5분 안에 하려면?');
    expect(screen.getByRole('button', { name: '참가자 A 모델 · Gemini 4 Carbon' })).toBeTruthy();
  });

  it('shows and copies confirmed turns after a partial discussion without inventing a conclusion or retrying', async () => {
    const user = userEvent.setup();
    const createSession = vi.fn((req: CreateDiscussionSessionRequest): Promise<DiscussionSessionResponse> =>
      Promise.resolve(
        makeMockSession(req, {
          status: 'partial',
          unavailableMessage: '두 번째 모델 응답을 확인하지 못했습니다.',
          turns: [
            {
              turnSeq: 1,
              role: 'a',
              model: req.models.a.id,
              text: '첫 번째 의견',
              reasoningSummary: null,
              jobId: 'discussion-turn-1',
              roundIndex: 1,
              stepLabel: 'A 초안',
              isSteering: false,
              events: [],
              createdAtMs: 1_795_000_000_100,
            },
          ],
        }),
      ),
    );
    const discussionClient: DiscussionRoomClient = {
      fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>((preset) =>
        Promise.resolve(makeMockHarness(preset ?? 'standard-debate')),
      ),
      createSession,
      streamSession: vi.fn<DiscussionRoomClient['streamSession']>(() => Promise.resolve()),
      submitIntervention: vi.fn<DiscussionRoomClient['submitIntervention']>(),
      stopSession: vi.fn<DiscussionRoomClient['stopSession']>(),
    };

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
          {
            turnSeq: 1,
            role: 'a',
            model: req.models.a.id,
            text: '참가자 A 실시간 첫 발언',
            reasoningSummary: null,
            jobId: `live-turn-${req.requestId ?? '1'}`,
            roundIndex: 1,
            stepLabel: 'A 초안',
            isSteering: false,
            events: [],
            createdAtMs: 1_795_000_000_100,
          },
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
          {
            turnSeq: nextTurnSeq,
            role: 'human',
            model: '사용자 중재',
            text,
            reasoningSummary: null,
            jobId: `human-${String(nextTurnSeq)}`,
            roundIndex: activeSession.roundCounter,
            stepLabel: null,
            isSteering: true,
            events: [],
            createdAtMs: 1_795_000_000_200,
          },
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
        discussionClient={{
          fetchHarness,
          createSession,
          streamSession,
          submitIntervention,
          stopSession,
        }}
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
        discussionClient={{
          fetchHarness,
          createSession,
          streamSession,
          submitIntervention,
          stopSession,
        }}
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

  it('keeps the user inside 토론실 when creating a project and clicking its + button', async () => {
    const user = userEvent.setup();
    render(<App desktopBridge={createStubBridge()} initialCenterView="discussion" skipInitialFetch={true} />);

    const room = screen.getByRole('region', { name: '모델 토론' });
    await user.type(within(room).getByLabelText('공통 목표'), '기존 초안');

    await user.click(screen.getByRole('button', { name: '프로젝트 만들기' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('로컬 폴더 경로'), '/Users/dev/herterarchy');
    await user.click(within(dialog).getByRole('button', { name: '프로젝트 만들기' }));

    expect(screen.getByRole('region', { name: '모델 토론' })).toBeTruthy();
    expect(screen.getByTestId('discussion-workspace-chip').textContent).toContain('herterarchy');

    await user.click(screen.getByRole('button', { name: 'herterarchy에서 새 토론' }));
    expect(screen.getByRole('region', { name: '모델 토론' })).toBeTruthy();
    expect(within(screen.getByRole('region', { name: '모델 토론' })).getByLabelText<HTMLTextAreaElement>('공통 목표').value).toBe('');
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
          {
            turnSeq: 1,
            role: 'moderator',
            model: storedSession.models.moderator.id,
            text: '실제 분석 응답 #6',
            reasoningSummary: null,
            jobId: 'turn-6',
            roundIndex: 2,
            stepLabel: '판정/결론',
            isSteering: false,
            events: [],
            createdAtMs: 1_795_000_000_600,
          },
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

    render(
      <App
        client={client}
        desktopBridge={createStubBridge()}
        initialCenterView="discussion"
        skipInitialFetch={true}
      />,
    );

    // Register a project workspace first
    await user.click(screen.getByRole('button', { name: '프로젝트 만들기' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('로컬 폴더 경로'), '/Users/dev/herterarchy');
    await user.click(within(dialog).getByRole('button', { name: '프로젝트 만들기' }));

    // Start a discussion under the registered project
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

    // Navigate away to New chat and verify clicking the project discussion restores 토론실 Arena
    await user.click(within(sidebar).getByRole('button', { name: '새 채팅' }));
    expect(screen.getByTestId('discussion-stage-container').hidden).toBe(true);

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

  it('starts with Right Workspace Pane collapsed on New chat and Skills, and auto-opens on Edited file / DAG / Swarm triggers', async () => {
    const user = userEvent.setup();
    const skills: readonly WorkspaceSkillView[] = [
      {
        id: 'codebase-refactor-guardian',
        name: 'Refactor Guardian',
        description: 'Enforce strict rules',
        scope: 'workspace',
        relativePath: '.agents/skills/codebase-refactor-guardian/SKILL.md',
      },
    ];

    const initialThread: ActiveThreadView = {
      threadId: 'thread-1',
      title: 'Align wire parsers',
      promptText: 'Clean up wire parsers',
      attachedSkillIds: ['codebase-refactor-guardian'],
      assistantIntro: 'Consolidating wire parsers.',
      microActions: [
        { id: 'act-1', kind: 'thought', label: 'Thought 4s' },
        {
          id: 'act-2',
          kind: 'edited',
          filePath: 'wire_parsers.py',
          addedLines: 48,
          deletedLines: 6,
        },
      ],
      stream: {
        streamKey: 'thread-1',
        snapshotId: null,
        text: 'Completed parser consolidation.',
        offset: 31,
        isCompleted: true,
        isStreaming: false,
        statusLabel: 'COMPLETED',
        errorMessage: null,
      },
      inlineProgress: {
        completedSteps: 1,
        totalSteps: 2,
        activeWorkers: 1,
        activeVerifiers: 1,
        swarmState: 'ACTIVE',
      },
    };

    const { container } = render(
      <App
        desktopBridge={createStubBridge()}
        initialCenterView="empty"
        initialSkills={skills}
        skipInitialFetch={true}
      />,
    );

    // Collapsed on New chat ("무엇을 만들어 볼까요?")
    expect(screen.getByText('무엇을 만들어 볼까요?')).not.toBeNull();
    expect(screen.queryByTestId('right-workspace-pane')).toBeNull();

    // Collapsed on Skills & Plugins
    await user.click(screen.getByRole('button', { name: '스킬 · 플러그인' }));
    expect(screen.queryByTestId('right-workspace-pane')).toBeNull();
    expect(screen.getByTestId('codex-skills-list')).toBeTruthy();
    expect(screen.queryByText(/가져온 스킬 경로/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Antigravity 스킬' }));
    expect(screen.getByTestId('antigravity-skills-list')).toBeTruthy();
    expect(screen.queryByText(/가져온 스킬 경로/)).toBeNull();
    await user.click(screen.getByRole('button', { name: '스킬 패키지' }));
    expect(screen.getByTestId('skill-packages-section')).toBeTruthy();
    expect(screen.queryByText(/SQLite DB/)).toBeNull();

    cleanup();

    // Now render an active thread (no auto-opened DAG/Swarm initially) and trigger via Edited file + DAG 보기
    render(
      <App
        desktopBridge={createStubBridge()}
        initialCenterView="thread"
        initialThread={initialThread}
        initialSkills={skills}
        skipInitialFetch={true}
      />,
    );

    expect(screen.queryByTestId('right-workspace-pane')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'wire_parsers.py' }));
    expect(screen.getByTestId('right-workspace-pane')).not.toBeNull();
    expect(screen.getByRole('tab', { name: '코드 변경' }).getAttribute('aria-selected')).toBe(
      'true',
    );

    await user.click(screen.getByRole('button', { name: '작업 패널 접기' }));
    expect(screen.queryByTestId('right-workspace-pane')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'DAG 보기' }));
    expect(screen.getByTestId('right-workspace-pane')).not.toBeNull();
    expect(screen.getByRole('tab', { name: /계획 · DAG/ }).getAttribute('aria-selected')).toBe(
      'true',
    );

    // Collapses again when switching to Skills
    await user.click(screen.getByRole('button', { name: '스킬 · 플러그인' }));
    expect(screen.queryByTestId('right-workspace-pane')).toBeNull();

    expect(EMOJI_PATTERN.test(container.textContent)).toBe(false);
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

    const { container } = render(
      <App
        client={client}
        desktopBridge={bridge}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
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

    await user.click(within(dialog).getByRole('button', { name: '프로젝트 만들기' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    expect(EMOJI_PATTERN.test(container.textContent)).toBe(false);
  });

  it('switches between COMPLETED and ACTIVE DAG nodes in App wired to StreamBufferStore without losing catch-up offset', async () => {
    const user = userEvent.setup();
    const workspaceId = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
    const goalId = parseGoalId('22222222-2222-4222-8222-222222222222');
    const node1 = parseNodeId('33333333-3333-4333-8333-333333333333');
    const node2 = parseNodeId('44444444-4444-4444-8444-444444444444');
    const snap1 = parseSnapshotId('55555555-5555-4555-8555-555555555555');
    const snap2 = parseSnapshotId('66666666-6666-4666-8666-666666666666');

    const streamStore = new StreamBufferStore();
    streamStore.seedCompletedBuffer({
      snapshotId: snap1,
      workspaceId,
      nodeId: node1,
      text: 'Node 1 full completed output',
      status: 'EXITED',
      exitCode: 0,
    });

    const noopClient = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: () => Promise.resolve(new Response(null, { status: 200 })),
    });
    // Seed active node 2 catch-up buffer directly via openStream + applyFrame simulation
    streamStore.bindNodeSnapshot(node2, snap2);
    // Use seed/openStream catch-up path: openStream creates entry, then snapshot_prefix populates 0..offset
    const abortStream = streamStore.openStream({
      client: new GatewayClient({
        baseUrl: 'https://gateway.example.com',
        fetchImpl: () =>
          Promise.resolve(
            new Response(
              new ReadableStream<Uint8Array>({
                start() {
                  // Keep stream open without closing until aborted
                },
              }),
              { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
            ),
          ),
      }),
      workspaceId,
      snapshotId: snap2,
      nodeId: node2,
      filter: {
        goalId,
        dagRevision: parseDagRevision(1),
        nodeId: node2,
        assignmentId: parseAssignmentId('77777777-7777-4777-8777-777777777777'),
        attempt: 0,
      },
    });
    streamStore.applyFrame(snap2, {
      type: 'snapshot_prefix',
      payload: {
        snapshotId: snap2,
        workspaceId,
        offset: 34,
        text: 'Active node 2 caught-up prefix 0..',
        status: 'SPAWNED',
      },
    });

    const dagState: DagStateView = {
      kind: 'found',
      goalId,
      dagRevision: 1,
      headRevision: 1,
      nodes: [
        {
          nodeId: node1,
          ordinal: 1,
          title: 'Scalar Types',
          objective: 'Consolidate scalar validators',
          acceptance: [],
          lifecycle: 'completed',
          lifecycleReason: null,
          status: 'completed',
          waitingOn: [],
          revision: 1,
          evidenceCount: 1,
          snapshotId: snap1,
        },
        {
          nodeId: node2,
          ordinal: 2,
          title: 'Wire Parsers',
          objective: 'Implement parsers',
          acceptance: [],
          lifecycle: 'active',
          lifecycleReason: null,
          status: 'active',
          waitingOn: [node1],
          revision: 1,
          evidenceCount: 0,
          snapshotId: snap2,
        },
      ],
      edges: [{ upstream: node1, downstream: node2 }],
      lineage: [],
    };

    render(
      <App
        client={noopClient}
        streamStore={streamStore}
        desktopBridge={createStubBridge()}
        initialCenterView="thread"
        initialDagState={dagState}
        skipInitialFetch={true}
      />,
    );

    // Click N2 active node -> renders caught-up prefix immediately
    await user.click(screen.getByRole('button', { name: /^2\. Wire Parsers/i }));
    expect(screen.getByTestId('stream-catchup-renderer').textContent).toContain(
      'Active node 2 caught-up prefix 0..',
    );

    // Switch to N1 completed -> instant full text
    await user.click(screen.getByRole('button', { name: /^1\. Scalar Types/i }));
    expect(screen.getByTestId('stream-catchup-renderer').textContent).toContain(
      'Node 1 full completed output',
    );

    // Live delta arrives for N2 while viewing N1
    streamStore.applyFrame(snap2, {
      type: 'delta',
      payload: {
        snapshotId: snap2,
        offset: 48,
        chunk: 'and delta tail',
      },
    });

    // Switch back to N2 -> immediately renders full caught-up + tail without restarting from 0
    await user.click(screen.getByRole('button', { name: /^2\. Wire Parsers/i }));
    expect(screen.getByTestId('stream-catchup-renderer').textContent).toContain(
      'Active node 2 caught-up prefix 0..and delta tail',
    );

    // Right Workspace Pane width expansion (text size moved to Settings > General)
    await user.click(screen.getByRole('button', { name: '작업 패널 넓게 보기' }));
    expect(screen.getByRole('button', { name: '작업 패널 기본 폭으로' })).not.toBeNull();

    abortStream();
  });

  it('supports manual folder path project creation in browser mode and keeps unscoped draft threads in Recents', async () => {
    const user = userEvent.setup();
  const chatFetch: typeof fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/diagnostics/console/chat')) {
      const rawBody: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : '{}');
      if (
        typeof rawBody !== 'object' ||
        rawBody === null ||
        Array.isArray(rawBody) ||
        !('thread_id' in rawBody) ||
        typeof rawBody.thread_id !== 'string'
      ) {
        return Promise.resolve(new Response('{}', { status: 400 }));
      }
      const threadId = rawBody.thread_id;
        return Promise.resolve(
          new Response(
            JSON.stringify({
            thread_id: threadId,
              turn_id: 'turn-1',
              reply: '안녕하세요, 무엇을 도와드릴까요?',
              model_id: 'claude-sonnet-5-5',
              provider: 'agy',
              effect: 'high',
              fast_mode: false,
              latency_ms: 321,
              created_at_ms: 1_763_000_000_000,
            execution_status: 'completed',
            reasoning_summary: null,
            events: [],
            error_code: null,
              messages: [],
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });
    const chatClient = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: chatFetch,
    });
    const { container } = render(
      <App client={chatClient} initialCenterView="empty" skipInitialFetch={true} />,
    );

    // Submit a prompt before selecting any workspace -> should appear in Recents
    const composer = screen.getByLabelText('프롬프트 입력');
    await user.type(composer, 'Inspect gateway output stream');
    await user.click(screen.getByRole('button', { name: '보내기' }));

    const sidebar = screen.getByLabelText('프로젝트와 최근 스레드');
    expect(within(sidebar).getByRole('button', { name: /Inspect gateway output stream/i })).not.toBeNull();

    // Navigate to Scheduled -> '내 워크스페이스' is rendered cleanly, then click Recents item to return
    await user.click(screen.getByRole('button', { name: '예약 작업' }));
    expect(screen.getByText('내 워크스페이스').className).not.toContain('font-mono');
    expect(screen.queryByRole('complementary', { name: '프로젝트와 최근 스레드' })).toBeNull();
    await user.click(screen.getByRole('button', { name: '새 채팅' }));
    const restoredSidebar = screen.getByLabelText('프로젝트와 최근 스레드');
    await user.click(within(restoredSidebar).getByRole('button', { name: /Inspect gateway output stream/i }));
    // Real multi-turn chat: the user bubble stays in the thread and the assistant reply renders.
    expect(screen.getByTestId('chat-bubble-user').textContent).toContain(
      'Inspect gateway output stream',
    );
    expect(await screen.findByText('안녕하세요, 무엇을 도와드릴까요?')).not.toBeNull();
    expect(screen.queryByText(/No execution output recorded yet/i)).toBeNull();

    // Open + 프로젝트 만들기 without desktopBridge and enter manual host path
    await user.click(screen.getByRole('button', { name: '프로젝트 만들기' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('직접 경로 입력')).not.toBeNull();

    const pathInput = within(dialog).getByLabelText('로컬 폴더 경로');
    await user.type(pathInput, '/workspace/herterarchy/heterarchy-demo');
    expect(within(dialog).getByDisplayValue('heterarchy-demo')).not.toBeNull();

    await user.click(within(dialog).getByRole('button', { name: '프로젝트 만들기' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(restoredSidebar).getByRole('button', { name: 'heterarchy-demo' })).not.toBeNull();

    expect(EMOJI_PATTERN.test(container.textContent)).toBe(false);
  });

  it('renders live CLI activity inside DiscussionArenaView without redundant scope pill', async () => {
    const user = userEvent.setup();
    const captured: { request: CreateDiscussionSessionRequest | null } = { request: null };
    let emitFrame: ((frame: DiscussionStreamFrame) => void) | undefined;
    let finishStream: (() => void) | undefined;

    const discussionClient: DiscussionRoomClient = {
      fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>((preset) =>
        Promise.resolve(makeMockHarness(preset ?? 'standard-debate')),
      ),
      createSession: vi.fn<DiscussionRoomClient['createSession']>((req) => {
        captured.request = req;
        return Promise.resolve(
          makeMockSession(req, {
            sessionId: 'session-arena-live',
            status: 'running',
            activeStep: {
              stepIndex: 0,
              role: 'a',
              model: req.models.a.id,
              label: 'A 초안',
              title: '참가자 A 초안',
              round: 1,
            },
          }),
        );
      }),
      streamSession: vi.fn<DiscussionRoomClient['streamSession']>((_sessionId, onFrame) => {
        emitFrame = onFrame;
        return new Promise<void>((resolve) => {
          finishStream = resolve;
        });
      }),
      submitIntervention: vi.fn<DiscussionRoomClient['submitIntervention']>(),
      stopSession: vi.fn<DiscussionRoomClient['stopSession']>(),
    };

    const openSourcesSidebarSpy = vi.fn();
    render(
      <DiscussionRoom
        active={true}
        activeWorkspaceName="herterarchy"
        activeWorkspacePath="/Users/dev/herterarchy"
        onOpenSourcesSidebar={openSourcesSidebarSpy}
        discussionClient={discussionClient}
      />,
    );

    expect(screen.queryByTestId('discussion-execution-scope-badge')).toBeNull();
    expect(screen.getByTestId('discussion-workspace-chip').textContent).toContain('herterarchy');

    await user.type(screen.getByLabelText('공통 목표'), '프로젝트 아키텍처 개선 방안');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));

    await waitFor(() => {
      expect(screen.getByTestId('discussion-arena-view')).not.toBeNull();
    });

    expect(screen.queryByTestId('discussion-execution-scope-badge')).toBeNull();
    expect(screen.getByTestId('discussion-topic-header').textContent).toContain('토론 주제');
    expect(screen.getByTestId('discussion-topic-header').textContent).toContain(
      '프로젝트 아키텍처 개선 방안',
    );
    expect(screen.getByTestId('discussion-wing-a')).toBeTruthy();
    expect(screen.getByTestId('discussion-wing-b')).toBeTruthy();
    expect(screen.getByTestId('discussion-arena-moderator-rostrum').textContent).toContain('중재자');
    const stepperText = screen.getByTestId('discussion-phase-stepper').textContent;
    expect(stepperText).toContain('독립 발제');
    expect(stepperText).toContain('상호 반박');
    expect(stepperText).toContain('수렴 판정·종합');
    expect(stepperText).not.toContain('쟁점 정리');
    expect(screen.getByTestId('discussion-live-steps-section')).toBeTruthy();
    expect(screen.queryByTestId('discussion-live-issues-section')).toBeNull();
    expect(screen.queryByTestId('discussion-live-questions-section')).toBeNull();
    expect(screen.queryByTestId('discussion-sources-section')).toBeNull();
    expect(screen.queryByTestId('discussion-sources-sidebar-hint')).toBeNull();

    const emitCliEvent = (event: ConsoleChatLiveEvent): void => {
      emitFrame?.({
        kind: 'live_event',
        liveEvent: {
          sessionId: 'session-arena-live',
          revision: event.sequence + 1,
          stepIndex: 0,
          role: 'a',
          event,
        },
      });
    };

    // Emit live CLI events while turn is in flight
    emitCliEvent({
      sequence: 1,
      eventType: 'item.started',
      itemType: 'command_execution',
      status: 'in_progress',
      actionKind: 'files',
      actionLabel: '프로젝트 파일 확인 중',
      detail: 'README.md',
      reasoningSummary: null,
      textPreview: null,
    });
    emitCliEvent({
      sequence: 2,
      eventType: 'item.started',
      itemType: 'web_search',
      status: 'in_progress',
      actionKind: 'search',
      actionLabel: '웹 검색 중',
      detail: 'heterarchy sse best practices',
      reasoningSummary: null,
      textPreview: null,
    });
    emitCliEvent({
      sequence: 3,
      eventType: 'item.completed',
      itemType: 'reasoning',
      status: 'completed',
      actionKind: 'thinking',
      actionLabel: '추론 정리 중',
      detail: null,
      reasoningSummary: '코드 구조와 최신 벤치마크를 교차 비교했습니다.',
      textPreview: null,
    });

    await waitFor(() => {
      const feed = screen.getByTestId('discussion-live-activity-feed');
      expect(feed.textContent).toContain('프로젝트 파일 확인 중');
      expect(feed.textContent).toContain('README.md');
      expect(feed.textContent).toContain('웹 검색 중');
      expect(feed.textContent).toContain('heterarchy sse best practices');
    });
    expect(screen.getByTestId('discussion-live-reasoning-scroll')).toBeTruthy();
    expect(screen.getByTestId('discussion-live-reasoning-summary').textContent).toContain(
      '코드 구조와 최신 벤치마크를 교차 비교했습니다.',
    );

    // Emit multi-line accumulated text preview and verify full coherent rendering (not single-line)
    emitCliEvent({
      sequence: 4,
      eventType: 'step_update',
      itemType: 'agent_response',
      status: 'ACTIVE',
      actionKind: 'writing',
      actionLabel: '발언 작성 중',
      detail: null,
      reasoningSummary: '코드 구조와 최신 벤치마크를 교차 비교했습니다.',
      textPreview: '첫 번째 핵심 분석 문단입니다.\n두 번째 문단도 한꺼번에 자연스럽게 이어집니다.',
    });
    await waitFor(() => {
      const preview = screen.getByTestId('discussion-live-text-preview');
      expect(preview.textContent).toContain('첫 번째 핵심 분석 문단입니다.');
      expect(preview.textContent).toContain('두 번째 문단도 한꺼번에 자연스럽게 이어집니다.');
    });

    // Finish turns with rich GFM Markdown, file reference link, and CLI directive artifact
    const req = captured.request;
    if (req === null) {
      throw new Error('expected createdRequest to be recorded');
    }
    const completedSnapshot = makeMockSession(req, {
      sessionId: 'session-arena-live',
      status: 'completed',
      activeStep: null,
      revision: 10,
      turns: [
        {
          turnSeq: 1,
          role: 'a',
          model: 'gemini-4-carbon',
          text: [
            '### 핵심 결론 요약',
            '',
            '::browser-complete{title="확인한 공개 저장소 열람 제한"}',
            '',
            '**[의견]** ***실행 엔진 이식*이 아니라 *하네스 계약 완결성*** 확보가 핵심입니다. 근거: [dag_harness.rs](file:///Users/dev/dag_harness.rs#L1-L69)',
            '',
            '| 대상 | 합의와 권고 |',
            '|---|---|',
            '| **DAG** | 병합본 목표 검증 우선 도입 |',
          ].join('\n'),
          reasoningSummary: '코드 구조와 최신 벤치마크를 교차 비교했습니다.\n세부 판단 근거.',
          jobId: 'turn-done-1',
          roundIndex: 1,
          stepLabel: 'A 초안',
          isSteering: false,
          events: [],
          createdAtMs: 1_795_000_001_000,
        },
        {
          turnSeq: 2,
          role: 'b',
          model: 'gpt-6.1-terra',
          text: '반론 근거로 [OMH README](https://github.com/rlaope/oh-my-hermes#readme) 및 `crates/forge-domain/src/swarm.rs`를 인용합니다.',
          reasoningSummary: null,
          jobId: 'turn-done-b',
          roundIndex: 1,
          stepLabel: 'B 초안',
          isSteering: false,
          events: [],
          createdAtMs: 1_795_000_002_000,
        },
        {
          turnSeq: 3,
          role: 'moderator',
          model: 'gpt-6.2-sol',
          text: '### 중재 최종 권고\n\n- **1순위**: Swarm 메시지 소비 판정 점검 ([실행 기록](/Users/dev/gpt-continuity.md:34))\n  - 재전달 조건 명시',
          reasoningSummary: null,
          jobId: 'turn-done-2',
          roundIndex: 2,
          stepLabel: '판정/결론',
          isSteering: false,
          events: [],
          createdAtMs: 1_795_000_003_000,
        },
      ],
    });
    emitFrame?.({ kind: 'snapshot', session: completedSnapshot });
    emitFrame?.({
      kind: 'done',
      done: { sessionId: 'session-arena-live', revision: 10, status: 'completed' },
    });
    finishStream?.();

    await waitFor(() => {
      expect(screen.getByText('핵심 결론 요약')).toBeTruthy();
    });
    expect(screen.queryByText(/::browser-complete/)).toBeNull();
    expect(screen.getAllByTestId('markdown-file-reference')[0]?.textContent).toContain('dag_harness.rs');
    expect(screen.getAllByTestId('markdown-file-reference')[0]?.textContent).toContain('#L1-L69');
    expect(screen.getByRole('table').textContent).toContain('병합본 목표 검증 우선 도입');
    expect(screen.getByRole('region', { name: '토론 결론' }).textContent).toContain(
      'Swarm 메시지 소비 판정 점검',
    );

    // Verify bottom cited-sources list is replaced with compact right-panel pointer hint
    expect(screen.queryByTestId('discussion-sources-section')).toBeNull();
    const sourcesHint = screen.getByTestId('discussion-sources-sidebar-hint');
    expect(sourcesHint.textContent).toContain('참가자별 인용 출처 총');
    expect(sourcesHint.textContent).toContain('우측 패널(출처·기록)에서 열람할 수 있어요.');
    await user.click(screen.getByTestId('discussion-open-sources-sidebar-button'));
    expect(openSourcesSidebarSpy).toHaveBeenCalledTimes(1);

    // Verify inline Full-Turn Reader opens full GFM & table and returns cleanly to Feed
    await user.click(screen.getByTestId('discussion-read-full-turn-1'));
    expect(screen.getByTestId('discussion-full-turn-reader')).toBeTruthy();
    expect(screen.getByRole('table').textContent).toContain('병합본 목표 검증 우선 도입');
    await user.click(screen.getByTestId('discussion-back-to-feed'));
    expect(screen.queryByTestId('discussion-full-turn-reader')).toBeNull();

    const reasoningToggle = screen.getByTestId('discussion-turn-reasoning-toggle');
    expect(reasoningToggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('discussion-turn-reasoning-panel')).toBeNull();

    await user.click(reasoningToggle);
    expect(reasoningToggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByTestId('discussion-turn-reasoning-panel').textContent).toContain('세부 판단 근거.');

    await user.click(reasoningToggle);
    expect(reasoningToggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('discussion-turn-reasoning-panel')).toBeNull();
  });

  it('keeps Scheduled free of the project sidebar and restores the previous chat sidebar preference', async () => {
    const user = userEvent.setup();
    render(<App initialCenterView="empty" skipInitialFetch={true} />);
    expect(screen.getByRole('complementary', { name: '프로젝트와 최근 스레드' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '예약 작업' }));
    expect(screen.queryByRole('complementary', { name: '프로젝트와 최근 스레드' })).toBeNull();
    expect(screen.queryByTestId('header-toggle-sidebar')).toBeNull();
    expect(screen.getByRole('button', { name: '프로젝트 사이드바 열기/닫기' }).hasAttribute('disabled')).toBe(true);
    await user.click(screen.getByRole('button', { name: '새 채팅' }));
    expect(screen.getByRole('complementary', { name: '프로젝트와 최근 스레드' })).toBeTruthy();
    await user.click(screen.getByTestId('header-toggle-sidebar'));
    await user.click(screen.getByRole('button', { name: '예약 작업' }));
    await user.click(screen.getByRole('button', { name: '새 채팅' }));
    expect(screen.queryByRole('complementary', { name: '프로젝트와 최근 스레드' })).toBeNull();
  });

  it('toggles the ProjectSidebar list open and closed from the ThreadHeader circular button', async () => {
    const user = userEvent.setup();
    render(
      <App
        desktopBridge={createStubBridge()}
        initialCenterView="discussion"
        skipInitialFetch={true}
      />,
    );

    expect(screen.getByRole('complementary', { name: '프로젝트와 최근 스레드' })).toBeTruthy();
    const toggleBtn = screen.getByTestId('header-toggle-sidebar');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');

    // Click once -> list disappears
    await user.click(toggleBtn);
    expect(screen.queryByRole('complementary', { name: '프로젝트와 최근 스레드' })).toBeNull();
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');

    // Click again -> list comes back
    await user.click(toggleBtn);
    expect(screen.getByRole('complementary', { name: '프로젝트와 최근 스레드' })).toBeTruthy();
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');
  });

  it('distinguishes usable vs quota-exhausted models in DiscussionRoom and replaces blocked seats in one click', async () => {
    const user = userEvent.setup();
    const discussionClient: DiscussionRoomClient = {
      fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>((preset) =>
        Promise.resolve(makeMockHarness(preset ?? 'standard-debate')),
      ),
      createSession: vi.fn<DiscussionRoomClient['createSession']>((req) =>
        Promise.resolve(makeMockSession(req)),
      ),
      streamSession: vi.fn<DiscussionRoomClient['streamSession']>(() => Promise.resolve()),
      submitIntervention: vi.fn<DiscussionRoomClient['submitIntervention']>(),
      stopSession: vi.fn<DiscussionRoomClient['stopSession']>(),
    };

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
      {
        project_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        display_name: 'persisted-repo',
        host_path: '/Users/dev/persisted-repo',
        created_at_ms: 1_763_000_000_000,
        updated_at_ms: 1_763_000_000_000,
      },
    ];
    let upsertCalls = 0;

    const gatewayFetch: typeof fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? 'GET';
      if (url.endsWith('/healthz')) {
        return Promise.resolve(
          new Response(JSON.stringify({ status: 'alive', request_id: 'req-health' }), {
            status: 200,
          }),
        );
      }
      if (url.endsWith('/diagnostics/console/projects') && method === 'GET') {
        return Promise.resolve(
          new Response(JSON.stringify({ projects: persistedProjects }), { status: 200 }),
        );
      }
      if (url.endsWith('/diagnostics/console/projects') && method === 'POST') {
        upsertCalls += 1;
        const parsed: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : '{}');
        const bodyRec =
          typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed : {};
        const displayName =
          'display_name' in bodyRec && typeof bodyRec.display_name === 'string'
            ? bodyRec.display_name
            : 'new-proj';
        const hostPath =
          'host_path' in bodyRec && typeof bodyRec.host_path === 'string'
            ? bodyRec.host_path
            : '/Users/dev/new-proj';
        const projectId =
          'project_id' in bodyRec && typeof bodyRec.project_id === 'string'
            ? bodyRec.project_id
            : 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
        const nextList = [
          {
            project_id: projectId,
            display_name: displayName,
            host_path: hostPath,
            created_at_ms: 1_763_000_001_000,
            updated_at_ms: 1_763_000_001_000,
          },
          ...persistedProjects,
        ];
        return Promise.resolve(new Response(JSON.stringify({ projects: nextList }), { status: 200 }));
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: gatewayFetch,
    });

    render(
      <App
        client={client}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
      />,
    );

    const sidebar = screen.getByLabelText('프로젝트와 최근 스레드');
    await waitFor(() => {
      expect(within(sidebar).getByRole('button', { name: 'persisted-repo' })).not.toBeNull();
    });

    await user.click(screen.getByRole('button', { name: '프로젝트 만들기' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('로컬 폴더 경로'), '/Users/dev/saved-debate-app');
    await user.click(within(dialog).getByRole('button', { name: '프로젝트 만들기' }));

    await waitFor(() => {
      expect(upsertCalls).toBe(1);
      expect(within(sidebar).getByRole('button', { name: 'saved-debate-app' })).not.toBeNull();
    });
  });

  it('batch-deletes server workspace scopes, persists tombstones across restart, and isolates typing renders', async () => {
    const user = userEvent.setup();
    const keepProjectId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const noise1Id = '11111111-1111-4111-8111-111111111111';
    const noise2Id = '22222222-2222-4222-8222-222222222222';
    const preHiddenId = '33333333-3333-4333-8333-333333333333';
    const locId = '44444444-4444-4444-8444-444444444444';

    const hiddenSet = new Set<string>([preHiddenId]);
    const batchPayloads: string[][] = [];
    const serverScopes = [
      {
        workspaceId: noise1Id,
        locationId: locId,
        locationRevision: 1,
        workspaceRevision: 1,
        locator: `hf1:${locId}:1:ZGFnLWFiLXdvcmtzcGFjZQ`,
        active: true,
        revision: 1,
        generation: 1,
        updatedAtMs: 1_763_000_000_001,
        replayed: false,
      },
      {
        workspaceId: noise2Id,
        locationId: locId,
        locationRevision: 1,
        workspaceRevision: 2,
        locator: `hf1:${locId}:2:ZGFnLWFiLXdvcmtzcGFjZQ`,
        active: true,
        revision: 1,
        generation: 1,
        updatedAtMs: 1_763_000_000_002,
        replayed: false,
      },
      {
        workspaceId: preHiddenId,
        locationId: locId,
        locationRevision: 1,
        workspaceRevision: 3,
        locator: `hf1:${locId}:3:b2xkLWRlbGV0ZWQtc2NvcGU`,
        active: true,
        revision: 1,
        generation: 1,
        updatedAtMs: 1_763_000_000_003,
        replayed: false,
      },
    ];
    const consoleProjects = [
      {
        project_id: keepProjectId,
        display_name: 'herterarchy',
        host_path: '/Users/dev/herterarchy',
        created_at_ms: 1_763_000_000_000,
        updated_at_ms: 1_763_000_000_010,
      },
    ];

    const gatewayFetch: typeof fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? 'GET';
      if (url.endsWith('/healthz')) {
        return Promise.resolve(
          new Response(JSON.stringify({ status: 'alive', request_id: 'req-health' }), {
            status: 200,
          }),
        );
      }
      if (url.endsWith('/diagnostics/console/projects') && method === 'GET') {
        return Promise.resolve(
          new Response(JSON.stringify({ projects: consoleProjects }), { status: 200 }),
        );
      }
      if (url.endsWith('/orchestrations/workspaces/scopes') && method === 'GET') {
        return Promise.resolve(new Response(JSON.stringify(serverScopes), { status: 200 }));
      }
      if (url.endsWith('/diagnostics/console/item-metadata') && method === 'GET') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: Array.from(hiddenSet).map((id) => ({
                item_kind: 'workspace',
                item_id: id,
                workspace_id: id,
                custom_title: null,
                is_favorite: false,
                is_deleted: true,
                updated_at_ms: 1_763_000_000_100,
              })),
            }),
            { status: 200 },
          ),
        );
      }
      if (url.endsWith('/diagnostics/console/projects/batch-delete') && method === 'POST') {
        const parsed: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : '{}');
        const ids =
          typeof parsed === 'object' &&
          parsed !== null &&
          'project_ids' in parsed &&
          Array.isArray(parsed.project_ids)
            ? parsed.project_ids.filter((item): item is string => typeof item === 'string')
            : [];
        batchPayloads.push(ids);
        for (const id of ids) {
          hiddenSet.add(id);
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              projects: consoleProjects,
              hidden_workspace_ids: Array.from(hiddenSet),
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: gatewayFetch,
    });

    const firstMount = render(
      <App
        client={client}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
      />,
    );

    const sidebar = screen.getByLabelText('프로젝트와 최근 스레드');
    await waitFor(() => {
      expect(within(sidebar).getAllByRole('button', { name: 'dag-ab-workspace' })).toHaveLength(2);
      expect(within(sidebar).getByRole('button', { name: 'herterarchy' })).not.toBeNull();
    });
    // Previously tombstoned server workspace stays hidden on initial bootstrap
    expect(within(sidebar).queryByRole('button', { name: 'old-deleted-scope' })).toBeNull();

    // Typing works smoothly inside the isolated composer before bulk project cleanup
    const composerInput = screen.getByLabelText<HTMLInputElement>('프롬프트 입력');
    await user.type(composerInput, 'optimize render');
    expect(composerInput.value).toBe('optimize render');

    // Multi-delete both dag-ab-workspace entries while keeping herterarchy intact
    await user.click(within(sidebar).getByLabelText('프로젝트와 채팅 검색'));
    await user.type(within(sidebar).getByLabelText('프로젝트 검색'), 'dag-ab');
    await user.click(within(sidebar).getByTestId('toggle-project-select-mode'));
    await user.click(within(sidebar).getByTestId('select-all-projects-checkbox'));
    expect(within(sidebar).getByTestId('bulk-delete-projects-btn').textContent).toBe('삭제 (2)');
    await user.click(within(sidebar).getByTestId('bulk-delete-projects-btn'));

    await waitFor(() => {
      expect(batchPayloads).toEqual([[noise1Id, noise2Id]]);
    });

    // Clear filter and verify only herterarchy remains
    await user.clear(within(sidebar).getByLabelText('프로젝트 검색'));
    expect(within(sidebar).queryByRole('button', { name: 'dag-ab-workspace' })).toBeNull();
    expect(within(sidebar).getByRole('button', { name: 'herterarchy' })).not.toBeNull();

    // Simulate full app restart against same server returning all scopes + updated item-metadata
    firstMount.unmount();
    render(
      <App
        client={client}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
      />,
    );

    const restartedSidebar = screen.getByLabelText('프로젝트와 최근 스레드');
    await waitFor(() => {
      expect(within(restartedSidebar).getByRole('button', { name: 'herterarchy' })).not.toBeNull();
    });
    expect(within(restartedSidebar).queryByRole('button', { name: 'dag-ab-workspace' })).toBeNull();
    expect(within(restartedSidebar).queryByRole('button', { name: 'old-deleted-scope' })).toBeNull();
  });

  it('falls back to unscoped global skills without error banner when active workspace is absent from Forge inventory', async () => {
    const user = userEvent.setup();
    const orphanWorkspaceId = '99999999-9999-4999-8999-999999999999';
    const locId = '88888888-8888-4888-8888-888888888888';
    const skillRequests: string[] = [];

    const gatewayFetch: typeof fetch = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/healthz')) {
        return Promise.resolve(
          new Response(JSON.stringify({ status: 'alive', request_id: 'req-health' }), {
            status: 200,
          }),
        );
      }
      if (url.endsWith('/orchestrations/workspaces/scopes')) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                workspaceId: orphanWorkspaceId,
                locationId: locId,
                locationRevision: 1,
                workspaceRevision: 1,
                locator: `hf1:${locId}:1:ZGFnLWFiLXdvcmtzcGFjZQ`,
                active: true,
                revision: 1,
                generation: 1,
                updatedAtMs: 1_763_000_000_001,
                replayed: false,
              },
            ]),
            { status: 200 },
          ),
        );
      }
      if (url.includes('/mixed/workspace-skills')) {
        skillRequests.push(url);
        if (url.includes(`workspaceId=${orphanWorkspaceId}`)) {
          return Promise.resolve(
            new Response(
              JSON.stringify({ detail: 'Requested Workspace was not found in Forge inventory' }),
              { status: 404 },
            ),
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              workspaceId: null,
              skills: [
                {
                  name: 'codegraph-operator',
                  description: 'Global skill loaded via fallback',
                  scope: 'global',
                  relativeId: 'codegraph-operator',
                },
              ],
              truncated: false,
            }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: gatewayFetch,
    });

    render(
      <App
        client={client}
        initialCenterView="skills"
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
      />,
    );

    await waitFor(() => {
      expect(skillRequests.some((u) => u.includes(`workspaceId=${orphanWorkspaceId}`))).toBe(true);
      expect(skillRequests.some((u) => u.endsWith('/mixed/workspace-skills'))).toBe(true);
    });
    expect(screen.queryByText(/Requested Workspace was not found in Forge inventory/i)).toBeNull();
    await user.click(screen.getByRole('button', { name: '스킬 · 플러그인' }));
    expect(screen.queryByText(/Requested Workspace was not found in Forge inventory/i)).toBeNull();
  });
});
