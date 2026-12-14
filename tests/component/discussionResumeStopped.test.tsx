import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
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
  DiscussionSessionSummary,
  DiscussionStreamFrame,
} from '../../src/renderer/api/types';
import {
  DiscussionRoom,
  type DiscussionRoomClient,
  type DiscussionRoomHandle,
} from '../../src/renderer/components/center/DiscussionRoom';
import { getModelCatalogSnapshot } from '../../src/renderer/config/modelCatalog';
import type { ModelAvailability } from '../../src/renderer/config/modelAvailability';
import { RealtimeSyncStore } from '../../src/renderer/stores/realtimeSyncStore';
import { StreamBufferStore } from '../../src/renderer/stores/streamBufferStore';
import { rememberSelectedProject } from '../fixtures/consoleProject';

function createStubBridge(pickedPath = '/Users/dev/demo-repo'): HeterarchyDesktopBridge {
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
    pickDirectory: vi.fn(() => Promise.resolve(pickedPath)),
    getAppInfo: vi.fn(() => Promise.resolve(appInfo)),
    getTerminalCapability: vi.fn(() => Promise.resolve(terminalStatus)),
    closeWindow: vi.fn(() => Promise.resolve()),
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
        defaultMaxRounds: 2,
      },
    ],
    defaultMaxRounds: 2,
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
        round: 1,
        role: 'moderator',
        opening: false,
        convergenceGate: false,
        shortLabel: '중재 1R',
        title: '중재자 1라운드 요약',
        instruction: '요약',
      },
      {
        stepIndex: 3,
        round: 2,
        role: 'moderator',
        opening: false,
        convergenceGate: true,
        shortLabel: '최종 결론',
        title: '중재자 수렴 결론',
        instruction: '결론 도출',
      },
    ],
    adaptiveRoundSteps: [
      {
        role: 'a',
        convergenceGate: false,
        shortLabel: 'R{{round}} A',
        title: '심층 A',
        finalShortLabel: null,
        finalTitle: null,
        instruction: '보강',
      },
      {
        role: 'b',
        convergenceGate: false,
        shortLabel: 'R{{round}} B',
        title: '심층 B',
        finalShortLabel: null,
        finalTitle: null,
        instruction: '보강',
      },
      {
        role: 'moderator',
        convergenceGate: true,
        shortLabel: 'R{{round}} 판정',
        title: '판정',
        finalShortLabel: '최종 결론',
        finalTitle: '최종 종합 결론',
        instruction: '판정',
      },
    ],
    humanFollowupSteps: [
      {
        role: 'moderator',
        convergenceGate: false,
        shortLabel: '중재 반영',
        title: '중재자 개입 반영',
        instruction: '개입 정리',
      },
    ],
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
  overrides: Partial<DiscussionSessionResponse> = {},
): DiscussionSessionResponse {
  const initialSteps = makeHarness(req.presetId ?? 'standard-debate').initialSteps.map((s) => ({
    ...s,
    isSteering: false,
    status: 'pending' as const,
  }));
  return {
    sessionId: 'disc-resume-1',
    requestId: req.requestId ?? 'req-resume-1',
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
    maxRounds: req.maxRounds ?? 2,
    steps: initialSteps,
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
    startedAtMs: 1_795_000_000_000,
    stepStartedAtMs: 1_795_000_000_000,
    createdAtMs: 1_795_000_000_000,
    updatedAtMs: 1_795_000_000_000,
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
    startedAtMs: session.startedAtMs,
    stepStartedAtMs: session.stepStartedAtMs,
    createdAtMs: session.createdAtMs,
    updatedAtMs: session.updatedAtMs,
  };
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Discussion mid-run stop & one-click resume UX', () => {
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
    vi.restoreAllMocks();
    cleanup();
  });

  it('shows sticky-header and bottom-of-feed resume actions after stopping at 2 turns and resumes streaming on click', async () => {
    const user = userEvent.setup();
    let emitFrame: ((frame: DiscussionStreamFrame) => void) | undefined;
    let streamCount = 0;
    let activeSession: DiscussionSessionResponse | null = null;
    let expectedModelAId = '';

    const createSession = vi.fn<DiscussionRoomClient['createSession']>((req) => {
      expectedModelAId = req.models.a.id;
      activeSession = makeSession(req, {
        sessionId: 'disc-stop-2turns',
        status: 'running',
        turns: [
          {
            turnSeq: 1,
            role: 'a',
            model: req.models.a.id,
            text: '참가자 A 첫 번째 발언',
            reasoningSummary: null,
            jobId: 'job-a-1',
            roundIndex: 1,
            stepLabel: 'A 초안',
            isSteering: false,
            events: [],
            createdAtMs: 1_795_000_000_100,
          },
          {
            turnSeq: 2,
            role: 'b',
            model: req.models.b.id,
            text: '참가자 B 두 번째 발언',
            reasoningSummary: null,
            jobId: 'job-b-2',
            roundIndex: 1,
            stepLabel: 'B 초안',
            isSteering: false,
            events: [],
            createdAtMs: 1_795_000_000_200,
          },
        ],
        steps: makeHarness().initialSteps.map((step, idx) => ({
          ...step,
          isSteering: false,
          status: idx < 2 ? ('completed' as const) : idx === 2 ? ('running' as const) : ('pending' as const),
        })),
        activeStep: {
          stepIndex: 2,
          role: 'moderator',
          model: req.models.moderator.id,
          label: '중재 1R',
          title: '중재자 1라운드 요약',
          round: 1,
        },
      });
      return Promise.resolve(activeSession);
    });

    const streamSession = vi.fn<DiscussionRoomClient['streamSession']>(
      async (_sessionId, onFrame, signal) => {
        streamCount += 1;
        emitFrame = onFrame;
        await new Promise<void>((resolve) => {
          signal?.addEventListener('abort', () => resolve(), { once: true });
        });
      },
    );

    const stopSession = vi.fn<DiscussionRoomClient['stopSession']>(() => {
      if (activeSession === null) {
        throw new Error('missing active session');
      }
      activeSession = {
        ...activeSession,
        status: 'partial',
        activeStep: null,
        stoppedByUser: true,
        unavailableMessage: '사용자가 토론을 중지했어요.',
        steps: activeSession.steps.map((step) =>
          step.status === 'running' ? { ...step, status: 'stopped' as const } : step,
        ),
        revision: activeSession.revision + 1,
      };
      return Promise.resolve(activeSession);
    });

    const resumeSession = vi.fn<NonNullable<DiscussionRoomClient['resumeSession']>>(
      (sessionId, req) => {
        if (activeSession === null) {
          throw new Error('missing active session');
        }
        activeSession = {
          ...activeSession,
          sessionId,
          status: 'running',
          stoppedByUser: false,
          unavailableMessage: null,
          models: req?.models ?? activeSession.models,
          steps: activeSession.steps.map((step) =>
            step.status === 'stopped' ? { ...step, status: 'running' as const } : step,
          ),
          activeStep: {
            stepIndex: 2,
            role: 'moderator',
            model: (req?.models ?? activeSession.models).moderator.id,
            label: '중재 1R',
            title: '중재자 1라운드 요약',
            round: 1,
          },
          revision: activeSession.revision + 1,
        };
        return Promise.resolve(activeSession);
      },
    );

    render(
      <DiscussionRoom
        active
        discussionClient={{
          fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>(() =>
            Promise.resolve(makeHarness()),
          ),
          createSession,
          streamSession,
          submitIntervention: vi.fn(),
          stopSession,
          resumeSession,
        }}
      />,
    );

    await user.type(screen.getByLabelText('공통 목표'), '중단 후 원클릭 이어가기 검증');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));
    await waitFor(() => {
      expect(streamSession).toHaveBeenCalledTimes(1);
    });

    await user.click(await screen.findByTestId('discussion-stop-button'));

    const banner = await screen.findByTestId('discussion-stopped-banner');
    expect(banner.textContent).toContain('완료된 발언 2개');
    expect(screen.queryByRole('alert')).toBeNull();

    // Stopped banner and recovery controls sit below the transcript feed (<ol aria-label="발언 기록">).
    const transcriptList = screen.getByRole('list', { name: '발언 기록' });
    expect(
      Boolean(transcriptList.compareDocumentPosition(banner) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);

    const headerResumeBtn = screen.getByTestId<HTMLButtonElement>('discussion-header-resume-button');
    const quickResumeBtn = screen.getByTestId<HTMLButtonElement>('discussion-quick-resume-button');
    expect(headerResumeBtn.textContent).toContain('다시 이어가기');
    expect(quickResumeBtn.textContent).toContain('중단 지점부터 다시 이어가기');
    expect(headerResumeBtn.disabled).toBe(false);
    expect(quickResumeBtn.disabled).toBe(false);

    // Recovery model-swap drawer is collapsed by default when current seats are usable, and toggles open/closed.
    expect(screen.queryByTestId('discussion-resume-recovery-bar')).toBeNull();
    await user.click(screen.getByTestId('discussion-toggle-model-swap-button'));
    expect(screen.getByTestId('discussion-resume-recovery-bar')).toBeTruthy();
    await user.click(screen.getByTestId('discussion-toggle-model-swap-button'));
    expect(screen.queryByTestId('discussion-resume-recovery-bar')).toBeNull();

    // Steering button focuses the docked '토론에 개입하기' box.
    await user.click(screen.getByTestId('discussion-stopped-steer-button'));
    expect(screen.getByTestId('discussion-intervention-box')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('직접 중재 입력'));

    // One-click quick resume sends current models and re-attaches live SSE stream.
    await user.click(quickResumeBtn);
    await waitFor(() => {
      expect(resumeSession).toHaveBeenCalledTimes(1);
      expect(streamCount).toBe(2);
    });
    expect(resumeSession.mock.calls[0]?.[0]).toBe('disc-stop-2turns');
    expect(resumeSession.mock.calls[0]?.[1]?.models?.a.id).toBe(expectedModelAId);
    expect(screen.queryByTestId('discussion-stopped-banner')).toBeNull();
    expect(screen.getByTestId('discussion-stop-button')).toBeTruthy();

    // Stop again and verify header CTA resume also works in 1 click.
    await user.click(await screen.findByTestId('discussion-stop-button'));
    const headerResumeAgain = await screen.findByTestId('discussion-header-resume-button');
    await user.click(headerResumeAgain);
    await waitFor(() => {
      expect(resumeSession).toHaveBeenCalledTimes(2);
      expect(streamCount).toBe(3);
    });
    expect(emitFrame).toBeDefined();
  });

  it('shows Stopped + Resume instead of red error alert when stopped before Turn 1 finishes (0 turns, status: unavailable)', async () => {
    const user = userEvent.setup();
    let activeSession: DiscussionSessionResponse | null = null;
    let streamCount = 0;

    const createSession = vi.fn<DiscussionRoomClient['createSession']>((req) => {
      activeSession = makeSession(req, {
        sessionId: 'disc-stop-turn0',
        status: 'running',
        turns: [],
        steps: makeHarness().initialSteps.map((step, idx) => ({
          ...step,
          isSteering: false,
          status: idx === 0 ? ('running' as const) : ('pending' as const),
        })),
      });
      return Promise.resolve(activeSession);
    });

    const streamSession = vi.fn<DiscussionRoomClient['streamSession']>(
      async (_sessionId, _onFrame, signal) => {
        streamCount += 1;
        await new Promise<void>((resolve) => {
          signal?.addEventListener('abort', () => resolve(), { once: true });
        });
      },
    );

    const stopSession = vi.fn<DiscussionRoomClient['stopSession']>(() => {
      if (activeSession === null) {
        throw new Error('missing active session');
      }
      activeSession = {
        ...activeSession,
        status: 'unavailable',
        activeStep: null,
        stoppedByUser: true,
        unavailableMessage: '사용자가 토론을 중지했어요.',
        steps: activeSession.steps.map((step, idx) =>
          idx === 0 ? { ...step, status: 'stopped' as const } : step,
        ),
        revision: activeSession.revision + 1,
      };
      return Promise.resolve(activeSession);
    });

    const resumeSession = vi.fn<NonNullable<DiscussionRoomClient['resumeSession']>>(
      (sessionId, req) => {
        if (activeSession === null) {
          throw new Error('missing active session');
        }
        activeSession = {
          ...activeSession,
          sessionId,
          status: 'running',
          stoppedByUser: false,
          unavailableMessage: null,
          models: req?.models ?? activeSession.models,
          steps: activeSession.steps.map((step, idx) =>
            idx === 0 ? { ...step, status: 'running' as const } : step,
          ),
          activeStep: {
            stepIndex: 0,
            role: 'a',
            model: (req?.models ?? activeSession.models).a.id,
            label: 'A 초안',
            title: '참가자 A 초안',
            round: 1,
          },
          revision: activeSession.revision + 1,
        };
        return Promise.resolve(activeSession);
      },
    );

    render(
      <DiscussionRoom
        active
        discussionClient={{
          fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>(() =>
            Promise.resolve(makeHarness()),
          ),
          createSession,
          streamSession,
          submitIntervention: vi.fn(),
          stopSession,
          resumeSession,
        }}
      />,
    );

    await user.type(screen.getByLabelText('공통 목표'), '첫 턴 완료 전 중지 테스트');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));
    await waitFor(() => {
      expect(streamSession).toHaveBeenCalledTimes(1);
    });

    await user.click(await screen.findByTestId('discussion-stop-button'));

    const banner = await screen.findByTestId('discussion-stopped-banner');
    expect(banner.textContent).toContain('완료된 발언 0개');
    expect(screen.queryByRole('alert')).toBeNull();

    const headerResumeBtn = screen.getByTestId<HTMLButtonElement>('discussion-header-resume-button');
    const quickResumeBtn = screen.getByTestId<HTMLButtonElement>('discussion-quick-resume-button');
    expect(headerResumeBtn.disabled).toBe(false);
    expect(quickResumeBtn.disabled).toBe(false);

    await user.click(headerResumeBtn);
    await waitFor(() => {
      expect(resumeSession).toHaveBeenCalledTimes(1);
      expect(streamCount).toBe(2);
    });
    expect(screen.queryByTestId('discussion-stopped-banner')).toBeNull();
    expect(screen.getByTestId('discussion-stop-button')).toBeTruthy();
  });

  it('keeps red error alert (and hides stopped banner) when status is unavailable with stoppedByUser=false', async () => {
    const user = userEvent.setup();

    render(
      <DiscussionRoom
        active
        discussionClient={{
          fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>(() =>
            Promise.resolve(makeHarness()),
          ),
          createSession: vi.fn<DiscussionRoomClient['createSession']>((req) =>
            Promise.resolve(
              makeSession(req, {
                sessionId: 'disc-err-0',
                status: 'unavailable',
                stoppedByUser: false,
                activeStep: null,
                unavailableMessage: '실행 엔진 연결에 실패했어요.',
              }),
            ),
          ),
          streamSession: vi.fn<DiscussionRoomClient['streamSession']>(() => Promise.resolve()),
          submitIntervention: vi.fn(),
          stopSession: vi.fn(),
        }}
      />,
    );

    await user.type(screen.getByLabelText('공통 목표'), '실제 오류 경계 검증');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('실행 엔진 연결에 실패했어요.');
    expect(screen.queryByTestId('discussion-stopped-banner')).toBeNull();
  });

  it('immediately enables header & quick resume when restoring a stopped DiscussionSessionSummary from the sidebar before getDiscussion resolves', async () => {
    const user = userEvent.setup();
    const projectId = '00000000-0000-4000-8000-000000000701';
    const locationId = '00000000-0000-4000-8000-000000000702';
    const sessionId = 'disc-sidebar-stopped-1';
    const models = getModelCatalogSnapshot().models;
    const modelA = models[0];
    const modelB = models[1];
    if (modelA === undefined || modelB === undefined) {
      throw new Error('expected at least 2 benchmark models');
    }

    const persistedStoppedSession = makeSession(
      {
        requestId: 'req-stopped-sidebar',
        goal: '사이드바에서 복구할 중지된 토론',
        presetId: 'standard-debate',
        maxRounds: 2,
        enableWebSearch: true,
        models: {
          a: {
            id: modelA.id,
            modelId: modelA.id,
            provider: modelA.provider,
            effect: modelA.defaultEffect,
            label: modelA.displayName,
          },
          moderator: {
            id: modelA.id,
            modelId: modelA.id,
            provider: modelA.provider,
            effect: modelA.defaultEffect,
            label: modelA.displayName,
          },
          b: {
            id: modelB.id,
            modelId: modelB.id,
            provider: modelB.provider,
            effect: modelB.defaultEffect,
            label: modelB.displayName,
          },
        },
        attachedSkills: [],
        workspaceId: projectId,
        workspaceName: 'herterarchy',
        workspacePath: '/Users/dev/herterarchy',
      },
      {
        sessionId,
        status: 'partial',
        stoppedByUser: true,
        activeStep: null,
        unavailableMessage: '사용자가 토론을 중지했어요.',
        steps: makeHarness().initialSteps.map((step, idx) => ({
          ...step,
          isSteering: false,
          status:
            idx < 2
              ? ('completed' as const)
              : idx === 2
                ? ('stopped' as const)
                : ('pending' as const),
        })),
        turns: [
          {
            turnSeq: 1,
            role: 'a',
            model: modelA.id,
            text: '저장된 A 발언',
            reasoningSummary: null,
            jobId: 'job-saved-1',
            roundIndex: 1,
            stepLabel: 'A 초안',
            isSteering: false,
            events: [],
            createdAtMs: 1_795_000_000_100,
          },
          {
            turnSeq: 2,
            role: 'b',
            model: modelB.id,
            text: '저장된 B 발언',
            reasoningSummary: null,
            jobId: 'job-saved-2',
            roundIndex: 1,
            stepLabel: 'B 초안',
            isSteering: false,
            events: [],
            createdAtMs: 1_795_000_000_200,
          },
        ],
        compactions: [],
      },
    );

    let resolveGetDiscussion: ((resp: Response) => void) | undefined;
    let resumeBodyText = '';
    const fetchSpy: typeof fetch = vi.fn<typeof fetch>((input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? 'GET';

      if (url.endsWith('/healthz')) {
        return Promise.resolve(jsonResponse({ status: 'alive', request_id: 'req-hz-resume' }));
      }
      if (url.endsWith('/diagnostics/console/projects') && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            projects: [
              {
                project_id: projectId,
                workspace_id: projectId,
                display_name: 'herterarchy',
                host_path: '/Users/dev/herterarchy',
                created_at_ms: 1_795_000_000_000,
                updated_at_ms: 1_795_000_000_000,
              },
            ],
          }),
        );
      }
      if (url.endsWith('/forges/locations/list')) {
        return Promise.resolve(
          jsonResponse({ forge_api: 1, request_id: 'req-loc', ok: true, result: { entries: [] } }),
        );
      }
      if (url.endsWith('/orchestrations/workspaces/scopes')) {
        return Promise.resolve(
          jsonResponse([
            {
              workspaceId: projectId,
              locationId,
              locationRevision: 1,
              workspaceRevision: 1,
              locator: { type: 'local', path: '/Users/dev/herterarchy' },
              active: true,
              revision: 1,
              generation: 1,
              updatedAtMs: 1_795_000_000_000,
              replayed: false,
            },
          ]),
        );
      }
      if (url.endsWith('/diagnostics/console/item-metadata')) {
        return Promise.resolve(jsonResponse({ items: [] }));
      }
      if (url.endsWith('/diagnostics/console/discussions') && method === 'GET') {
        return Promise.resolve(
          jsonResponse({ sessions: [toSummary(persistedStoppedSession)] }),
        );
      }
      if (url.endsWith(`/diagnostics/console/discussions/${sessionId}`) && method === 'GET') {
        return new Promise<Response>((resolve) => {
          resolveGetDiscussion = resolve;
        });
      }
      if (url.endsWith(`/diagnostics/console/discussions/${sessionId}/resume`) && method === 'POST') {
        resumeBodyText = typeof init?.body === 'string' ? init.body : '';
        return Promise.resolve(
          jsonResponse({
            ...persistedStoppedSession,
            status: 'running',
            stoppedByUser: false,
            unavailableMessage: null,
            activeStep: {
              stepIndex: 2,
              role: 'moderator',
              model: persistedStoppedSession.models.moderator.id,
              label: '중재 1R',
              title: '중재자 1라운드 요약',
              round: 1,
            },
            revision: persistedStoppedSession.revision + 1,
          }),
        );
      }
      if (url.endsWith(`/diagnostics/console/discussions/${sessionId}/stream`) && method === 'GET') {
        return Promise.resolve(
          new Response(
            new ReadableStream<Uint8Array>({
              start() {
                // Keep SSE open cleanly
              },
            }),
            { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
          ),
        );
      }
      if (url.includes('/diagnostics/console/discussion/harness')) {
        return Promise.resolve(jsonResponse(makeHarness()));
      }
      if (url.endsWith('/diagnostics/console/discussion/personas')) {
        return Promise.resolve(jsonResponse({ personas: [] }));
      }
      if (url.endsWith('/diagnostics/console/cli')) {
        return Promise.resolve(
          jsonResponse({
            defaultBackend: 'codex',
            defaultModel: modelA.id,
            defaultEffect: modelA.defaultEffect,
            profiles: [],
          }),
        );
      }
      if (url.endsWith('/orchestrations/profiles?limit=64')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url.endsWith('/diagnostics/console/notifications')) {
        return Promise.resolve(
          jsonResponse({ redisConnected: false, channel: 'none', retentionDays: 3, items: [] }),
        );
      }
      if (url.includes('/orchestrations/workspaces/')) {
        return Promise.resolve(jsonResponse({ runs: [] }));
      }
      if (url.includes('/mixed/workspace-skills')) {
        return Promise.resolve(
          jsonResponse({ workspaceId: projectId, skills: [], truncated: false }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: fetchSpy,
    });

    rememberSelectedProject(projectId);
    render(
      <App
        client={client}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
        desktopBridge={createStubBridge()}
        initialCenterView="discussion"
      />,
    );

    const sidebar = screen.getByLabelText('프로젝트와 최근 스레드');
    const discussionRow = await within(sidebar).findByTestId(
      `sidebar-project-thread-${sessionId}`,
    );
    await user.click(
      within(discussionRow).getByRole('button', { name: /사이드바에서 복구할 중지된 토론/ }),
    );

    // Even BEFORE getDiscussion completes (steps=[] -> step.status === undefined), Resume controls MUST be visible and enabled!
    const bannerBeforeGet = await screen.findByTestId('discussion-stopped-banner');
    expect(bannerBeforeGet).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    const headerResumeBeforeGet = screen.getByTestId<HTMLButtonElement>(
      'discussion-header-resume-button',
    );
    const quickResumeBeforeGet = screen.getByTestId<HTMLButtonElement>(
      'discussion-quick-resume-button',
    );
    expect(headerResumeBeforeGet.disabled).toBe(false);
    expect(quickResumeBeforeGet.disabled).toBe(false);

    // Now resolve getDiscussion and verify hydrated turns + resume click both work!
    act(() => {
      resolveGetDiscussion?.(jsonResponse(persistedStoppedSession));
    });

    await waitFor(() => {
      expect(screen.getByText('저장된 A 발언')).toBeTruthy();
      expect(screen.getByTestId('discussion-stopped-banner').textContent).toContain(
        '완료된 발언 2개',
      );
    });

    await user.click(screen.getByTestId('discussion-quick-resume-button'));
    await waitFor(() => {
      expect(resumeBodyText.length).toBeGreaterThan(0);
      expect(screen.getByTestId('discussion-stop-button')).toBeTruthy();
    });
  });

  it('requires model swap and scrolls recovery bar into view when current seat is blocked on a stopped session', async () => {
    const user = userEvent.setup();
    const scrollSpy = vi
      .spyOn(Element.prototype, 'scrollIntoView')
      .mockImplementation(() => undefined);

    const catalog = getModelCatalogSnapshot();
    const modelA = catalog.modelsById.get('gpt-6.2-sol') ?? catalog.defaultModel;
    const modelB = catalog.modelsById.get('gpt-6.1-terra') ?? catalog.defaultModel;
    const blockedMap = new Map<string, ModelAvailability>([
      [
        modelB.id,
        {
          modelId: modelB.id,
          group: 'codex',
          usable: false,
          status: 'exhausted',
          remainingPct: 0,
          resetsAtSec: null,
          badgeLabel: '한도 소진',
          resetLabel: null,
          reasonText: '사용 한도가 소진되었습니다.',
        },
      ],
    ]);

    const resumeSession = vi.fn<NonNullable<DiscussionRoomClient['resumeSession']>>(
      (sessionId, req) =>
        Promise.resolve(
          makeSession(
            {
              requestId: 'req-blocked-stop',
              goal: '차단 좌석 교체 후 이어가기',
              presetId: 'standard-debate',
              maxRounds: 2,
              models: req?.models ?? {
                a: {
                  id: modelA.id,
                  modelId: modelA.id,
                  provider: modelA.provider,
                  effect: modelA.defaultEffect,
                  label: modelA.displayName,
                },
                moderator: {
                  id: modelA.id,
                  modelId: modelA.id,
                  provider: modelA.provider,
                  effect: modelA.defaultEffect,
                  label: modelA.displayName,
                },
                b: {
                  id: modelB.id,
                  modelId: modelB.id,
                  provider: modelB.provider,
                  effect: modelB.defaultEffect,
                  label: modelB.displayName,
                },
              },
              attachedSkills: [],
              enableWebSearch: true,
              workspaceId: null,
              workspaceName: null,
              workspacePath: null,
            },
            { sessionId, status: 'running', stoppedByUser: false },
          ),
        ),
    );

    const controllerRef = createRef<DiscussionRoomHandle>();
    render(
      <DiscussionRoom
        active
        controllerRef={controllerRef}
        modelAvailability={blockedMap}
        discussionClient={{
          fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>(() =>
            Promise.resolve(makeHarness()),
          ),
          createSession: vi.fn(),
          streamSession: vi.fn<DiscussionRoomClient['streamSession']>(() => Promise.resolve()),
          submitIntervention: vi.fn(),
          stopSession: vi.fn(),
          resumeSession,
        }}
      />,
    );

    act(() => {
      controllerRef.current?.restoreSession({
        sessionId: 'disc-blocked-stop',
        workspaceId: null,
        workspaceName: null,
        workspacePath: null,
        title: '차단 좌석 교체 후 이어가기',
        goal: '차단 좌석 교체 후 이어가기',
        models: { a: modelA, moderator: modelA, b: modelB },
        effects: { a: modelA.defaultEffect, moderator: modelA.defaultEffect, b: modelB.defaultEffect },
        attachedSkillIds: [],
        steps: [],
        turns: [],
        status: 'unavailable',
        result: null,
        unavailableMessage: '사용자가 토론을 중지했어요.',
        stoppedByUser: true,
        roundCounter: 1,
        updatedAtMs: 1_795_000_000_100,
      });
    });

    const recoveryBar = await screen.findByTestId('discussion-resume-recovery-bar');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByTestId('discussion-stopped-banner').textContent).toContain('완료된 발언 0개');
    expect(screen.getByTestId<HTMLButtonElement>('discussion-quick-resume-button').disabled).toBe(
      true,
    );

    const headerResumeBtn = screen.getByTestId<HTMLButtonElement>(
      'discussion-header-resume-button',
    );
    expect(headerResumeBtn.disabled).toBe(false);

    scrollSpy.mockClear();
    await user.click(headerResumeBtn);
    expect(resumeSession).not.toHaveBeenCalled();
    expect(scrollSpy).toHaveBeenCalled();

    const seatBRecovery = within(recoveryBar).getByTestId('discussion-resume-seat-b');
    await user.click(within(seatBRecovery).getByRole('button', { name: /참가자 B 재개 모델/ }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Gemini 4 Carbon' }));
    await user.click(screen.getByTestId('discussion-resume-submit-button'));

    await waitFor(() => {
      expect(resumeSession).toHaveBeenCalledTimes(1);
    });
    expect(resumeSession.mock.calls[0]?.[1]?.models?.b.id).toBe('gemini-4-carbon');
  });
});
