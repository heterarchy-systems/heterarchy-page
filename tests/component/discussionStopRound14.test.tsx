import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GatewayHttpError } from '../../src/renderer/api/gatewayErrors';
import type {
  CreateDiscussionSessionRequest,
  DiscussionHarnessTemplate,
  DiscussionSessionResponse,
} from '../../src/renderer/api/types';
import {
  DiscussionRoom,
  type DiscussionRoomClient,
} from '../../src/renderer/components/center/DiscussionRoom';
import {
  STALE_STARTED_AT_THRESHOLD_MS,
  resolveEffectiveDiscussionStartedAtMs,
} from '../../src/renderer/components/center/discussionStopHelpers';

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

function makeRunningSession(
  req: CreateDiscussionSessionRequest,
  overrides: Partial<DiscussionSessionResponse> = {},
): DiscussionSessionResponse {
  const now = Date.now();
  return {
    sessionId: 'disc-round14-stop',
    requestId: req.requestId ?? 'req-round14-stop',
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
    steps: makeHarness().initialSteps.map((step, idx) => ({
      ...step,
      isSteering: false,
      status: idx === 0 ? 'running' : 'pending',
    })),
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
    startedAtMs: now,
    stepStartedAtMs: now,
    createdAtMs: now,
    updatedAtMs: now,
    ...overrides,
  };
}

describe('Round 14 DiscussionRoom stop UX and stale elapsed clock guard', () => {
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

  it('disables duplicate stop clicks with 중지 중... feedback, detaches SSE, and transitions cleanly out of running', async () => {
    const user = userEvent.setup();
    let streamAborted = false;
    let resolveStop: ((value: DiscussionSessionResponse) => void) | undefined;
    const createdRef: { current: DiscussionSessionResponse | null } = { current: null };

    const createSession = vi.fn<DiscussionRoomClient['createSession']>((req) => {
      createdRef.current = makeRunningSession(req, {
        // Multi-day stale startedAtMs (> 24h before stepStartedAtMs) must not show multi-day clock.
        startedAtMs: Date.now() - 4 * 86_400_000,
        stepStartedAtMs: Date.now() - 5_000,
      });
      return Promise.resolve(createdRef.current);
    });
    const streamSession = vi.fn<DiscussionRoomClient['streamSession']>(
      async (_sessionId, _onFrame, signal) => {
        await new Promise<void>((resolve) => {
          signal?.addEventListener(
            'abort',
            () => {
              streamAborted = true;
              resolve();
            },
            { once: true },
          );
        });
      },
    );
    const stopSession = vi.fn<DiscussionRoomClient['stopSession']>(
      () =>
        new Promise<DiscussionSessionResponse>((resolve) => {
          resolveStop = resolve;
        }),
    );

    render(
      <DiscussionRoom
        active
        discussionClient={{
          fetchHarness: vi.fn(() => Promise.resolve(makeHarness())),
          createSession,
          streamSession,
          submitIntervention: vi.fn(),
          stopSession,
        }}
      />,
    );

    await user.type(screen.getByLabelText('공통 목표'), 'Round 14 토론 중지 UX 검증');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));

    const elapsedBadge = await screen.findByTestId('discussion-elapsed-badge');
    // Stale 4-day-old startedAtMs fell back to stepStartedAtMs (~00:05), NOT 96 hours!
    expect(elapsedBadge.textContent).toMatch(/전체 00:\d{2}/);

    const stopButton = screen.getByTestId<HTMLButtonElement>('discussion-stop-button');
    await user.click(stopButton);

    expect(streamAborted).toBe(true);
    expect(stopButton.disabled).toBe(true);
    expect(stopButton.textContent).toContain('중지 중...');
    // Clicking again while in-flight must not dispatch a second stopSession call.
    await user.click(stopButton);
    expect(stopSession).toHaveBeenCalledTimes(1);

    const snapshot = createdRef.current;
    if (snapshot === null) {
      throw new Error('expected createdSession');
    }
    resolveStop?.({
      ...snapshot,
      status: 'partial',
      activeStep: null,
      stoppedByUser: true,
      unavailableMessage: '사용자가 토론을 중지했습니다.',
      revision: 2,
    });

    await waitFor(() => {
      expect(screen.queryByTestId('discussion-stop-button')).toBeNull();
    });
    expect(screen.queryByTestId('discussion-stop-error-banner')).toBeNull();
  });

  it('recovers via getSession when stopSession returns 409 because the session already finished on the server', async () => {
    const user = userEvent.setup();
    let createdSession: DiscussionSessionResponse | null = null;

    const createSession = vi.fn<DiscussionRoomClient['createSession']>((req) => {
      createdSession = makeRunningSession(req, { sessionId: 'disc-409-finished' });
      return Promise.resolve(createdSession);
    });
    const streamSession = vi.fn<DiscussionRoomClient['streamSession']>(
      async (_sessionId, _onFrame, signal) => {
        await new Promise<void>((resolve) => {
          signal?.addEventListener('abort', () => resolve(), { once: true });
        });
      },
    );
    const stopSession = vi.fn<DiscussionRoomClient['stopSession']>(() =>
      Promise.reject(new GatewayHttpError(409, 'INVALID_STATE', 'Session already completed')),
    );
    const getSession = vi.fn<NonNullable<DiscussionRoomClient['getSession']>>(() => {
      if (createdSession === null) {
        throw new Error('missing session');
      }
      return Promise.resolve({
        ...createdSession,
        status: 'completed',
        activeStep: null,
        turns: [
          {
            turnSeq: 1,
            role: 'moderator',
            model: createdSession.models.moderator.id,
            text: '이미 완료된 최종 결론입니다.',
            reasoningSummary: null,
            jobId: 'job-final',
            roundIndex: 1,
            stepLabel: '최종 결론',
            isSteering: false,
            events: [],
            createdAtMs: Date.now(),
          },
        ],
        revision: 3,
      });
    });

    render(
      <DiscussionRoom
        active
        discussionClient={{
          fetchHarness: vi.fn(() => Promise.resolve(makeHarness())),
          createSession,
          streamSession,
          submitIntervention: vi.fn(),
          stopSession,
          getSession,
        }}
      />,
    );

    await user.type(screen.getByLabelText('공통 목표'), '409 완료 동기화 검증');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));
    await user.click(await screen.findByTestId('discussion-stop-button'));

    await waitFor(() => {
      expect(getSession).toHaveBeenCalledWith('disc-409-finished');
      expect(screen.queryByTestId('discussion-stop-button')).toBeNull();
    });
    expect(screen.getByText('결론 완료')).toBeTruthy();
    expect(screen.queryByTestId('discussion-stop-error-banner')).toBeNull();
  });

  it('surfaces a visible error banner and re-enables retry when stopSession fails over network', async () => {
    const user = userEvent.setup();
    const createSession = vi.fn<DiscussionRoomClient['createSession']>((req) =>
      Promise.resolve(makeRunningSession(req, { sessionId: 'disc-network-fail' })),
    );
    const streamSession = vi.fn<DiscussionRoomClient['streamSession']>(
      async (_sessionId, _onFrame, signal) => {
        await new Promise<void>((resolve) => {
          signal?.addEventListener('abort', () => resolve(), { once: true });
        });
      },
    );
    const stopSession = vi.fn<DiscussionRoomClient['stopSession']>(() =>
      Promise.reject(new Error('Gateway offline during stop')),
    );
    const getSession = vi.fn<NonNullable<DiscussionRoomClient['getSession']>>(() =>
      Promise.reject(new Error('Gateway offline')),
    );

    render(
      <DiscussionRoom
        active
        discussionClient={{
          fetchHarness: vi.fn(() => Promise.resolve(makeHarness())),
          createSession,
          streamSession,
          submitIntervention: vi.fn(),
          stopSession,
          getSession,
        }}
      />,
    );

    await user.type(screen.getByLabelText('공통 목표'), '네트워크 오류 배너 검증');
    await user.click(screen.getByRole('button', { name: '토론 시작' }));
    await user.click(await screen.findByTestId('discussion-stop-button'));

    const alertBanner = await screen.findByTestId('discussion-stop-error-banner');
    expect(alertBanner.textContent).toContain('Gateway offline during stop');

    const retryStopButton = screen.getByTestId<HTMLButtonElement>('discussion-stop-button');
    expect(retryStopButton.disabled).toBe(false);
    expect(retryStopButton.textContent).toContain('토론 중지');
  });

  it('guards resolveEffectiveDiscussionStartedAtMs against multi-day stale timestamps while preserving normal runs', () => {
    const stepNow = 1_795_782_173_000;
    const staleFourDaysAgo = stepNow - 4 * STALE_STARTED_AT_THRESHOLD_MS;
    const normalThreeMinutesAgo = stepNow - 180_000;

    expect(resolveEffectiveDiscussionStartedAtMs(staleFourDaysAgo, stepNow, stepNow)).toBe(stepNow);
    expect(resolveEffectiveDiscussionStartedAtMs(normalThreeMinutesAgo, stepNow, stepNow)).toBe(
      normalThreeMinutesAgo,
    );
    expect(resolveEffectiveDiscussionStartedAtMs(undefined, null, stepNow)).toBe(stepNow);
  });
});
