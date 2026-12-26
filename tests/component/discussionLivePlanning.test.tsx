import { createRef } from 'react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GatewayHttpError } from '../../src/renderer/api/gatewayClient';
import type {
  CreateDiscussionSessionRequest,
  DiscussionCompactionItem,
  DiscussionPlanHandoffResponse,
  DiscussionPlanHandoffStreamFrame,
  DiscussionSessionResponse,
} from '../../src/renderer/api/types';
import {
  DiscussionRoom,
  type DiscussionRoomHandle,
  type DiscussionSessionSnapshot,
} from '../../src/renderer/components/center/DiscussionRoom';
import {
  type DiscussionRoomClient,
} from '../../src/renderer/components/center/runDiscussion';
import { defaultNotificationCenterStore } from '../../src/renderer/stores/notificationCenterStore';
import { makePlanningHarness } from '../helpers/discussionFixtures';

function makeCompletedSession(req: CreateDiscussionSessionRequest): DiscussionSessionResponse {
  const now = 1_700_000_000_000;
  return {
    sessionId: 'disc-live-plan-1',
    requestId: req.requestId ?? 'req-live-plan-1',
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
    maxRounds: req.maxRounds ?? 2,
    steps: [
      {
        stepIndex: 0,
        round: 1,
        role: 'a',
        opening: true,
        blindParallel: false,
        convergenceGate: false,
        isSteering: false,
        shortLabel: '1R A',
        title: '참가자 A 1R',
        instruction: '초안',
        status: 'completed',
      },
      {
        stepIndex: 1,
        round: 1,
        role: 'b',
        opening: true,
        blindParallel: false,
        convergenceGate: false,
        isSteering: false,
        shortLabel: '1R B',
        title: '참가자 B 1R',
        instruction: '반론',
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
        instruction: '결론 도출',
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
        text: '초안에서 `src/renderer/App.tsx`의 워크스페이스 바인딩을 지적했습니다.',
        jobId: 'job-a-1',
        latencyMs: 900,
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
        text: '`src/renderer/components/center/DiscussionRoom.tsx`의 스트리밍 상태 분리가 필요합니다.',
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
        text: '합의 결론: 두 경로를 분리하여 실시간 Planning 인스펙터를 구현합니다.',
        jobId: 'job-mod-final',
        latencyMs: 1200,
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
    updatedAtMs: now + 2000,
  };
}

function makePlanResponse(
  overrides: Partial<DiscussionPlanHandoffResponse> = {},
): DiscussionPlanHandoffResponse {
  return {
    sessionId: 'disc-live-plan-1',
    moderatorModel: 'gpt-6.2-sol',
    planTitle: '실시간 계획 인스펙터 및 DAG 실행 전환',
    planPrompt: '1. SSE 스트림 계약 연결\n2. 인스펙터 패널에서 추론·탐색 로그 표시',
    recommendedMode: 'dag',
    citedPaths: [
      'src/renderer/App.tsx',
      'src/renderer/components/center/DiscussionRoom.tsx',
    ],
    generatedAtMs: 1_700_000_020_000,
    ...overrides,
  };
}

function makeBaseRoomClient(
  overrides: Partial<DiscussionRoomClient> = {},
): DiscussionRoomClient {
  return {
    fetchHarness: vi.fn<DiscussionRoomClient['fetchHarness']>(() =>
      Promise.resolve(makePlanningHarness()),
    ),
    createSession: vi.fn<DiscussionRoomClient['createSession']>((req) =>
      Promise.resolve(makeCompletedSession(req)),
    ),
    streamSession: vi.fn<DiscussionRoomClient['streamSession']>(() => Promise.resolve()),
    submitIntervention: vi.fn<DiscussionRoomClient['submitIntervention']>(),
    stopSession: vi.fn<DiscussionRoomClient['stopSession']>(),
    getSession: vi.fn<DiscussionRoomClient['getSession']>(),
    planHandoff: vi.fn<NonNullable<DiscussionRoomClient['planHandoff']>>(() =>
      Promise.resolve(makePlanResponse()),
    ),
    ...overrides,
  };
}

async function startCompletedDiscussion(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('공통 목표'), '중재자 실시간 계획 인스펙터 구현');
  await user.click(screen.getByRole('button', { name: '토론 시작' }));
  await screen.findByTestId('discussion-start-planning-button');
  return user;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Discussion Live Moderator Planning Inspector & streaming handoff', () => {
  it('falls back cleanly to planHandoff when streamPlanHandoff is omitted or returns 404', async () => {
    const planHandoff = vi.fn<NonNullable<DiscussionRoomClient['planHandoff']>>(() =>
      Promise.resolve(makePlanResponse({ planTitle: '레거시 폴백 계획' })),
    );

    // Case A: streamPlanHandoff omitted
    render(
      <DiscussionRoom
        active
        activeWorkspaceId="ws-1"
        activeWorkspaceName="heterarchy"
        discussionClient={makeBaseRoomClient({ planHandoff })}
      />,
    );

    const userA = await startCompletedDiscussion();
    await userA.click(screen.getByTestId('discussion-start-planning-button'));

    const panelA = await screen.findByTestId('discussion-handoff-panel');
    expect(planHandoff).toHaveBeenCalledTimes(1);
    expect(panelA.textContent).toContain('레거시 폴백 계획');
    expect(within(panelA).queryByTestId('toggle-planning-trace-btn')).toBeNull();

    // Case B: streamPlanHandoff returns 404 -> falls back to planHandoff
    cleanup();
    const stream404 = vi.fn<NonNullable<DiscussionRoomClient['streamPlanHandoff']>>(() =>
      Promise.reject(new GatewayHttpError(404, 'NOT_FOUND', 'Stream route not enabled')),
    );
    const planHandoff404Fallback = vi.fn<NonNullable<DiscussionRoomClient['planHandoff']>>(() =>
      Promise.resolve(makePlanResponse({ planTitle: '404 폴백 계획' })),
    );

    render(
      <DiscussionRoom
        active
        activeWorkspaceId="ws-1"
        activeWorkspaceName="heterarchy"
        discussionClient={makeBaseRoomClient({
          streamPlanHandoff: stream404,
          planHandoff: planHandoff404Fallback,
        })}
      />,
    );

    const userB = await startCompletedDiscussion();
    await userB.click(screen.getByTestId('discussion-start-planning-button'));

    const panelB = await screen.findByTestId('discussion-handoff-panel');
    expect(stream404).toHaveBeenCalledTimes(1);
    expect(planHandoff404Fallback).toHaveBeenCalledTimes(1);
    expect(panelB.textContent).toContain('404 폴백 계획');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps plan handoff running across project switches and follow-up restoreSession refreshes, and aborts only on explicit cancel', async () => {
    interface PendingStreamCall {
      readonly sessionId: string;
      readonly onFrame: (frame: DiscussionPlanHandoffStreamFrame) => void;
      readonly signal: AbortSignal | undefined;
      readonly resolve: (resp: DiscussionPlanHandoffResponse) => void;
      readonly reject: (err: unknown) => void;
    }
    const streamCalls: PendingStreamCall[] = [];
    const streamPlanHandoff = vi.fn<NonNullable<DiscussionRoomClient['streamPlanHandoff']>>(
      (sessionId, _request, onFrame, signal) =>
        new Promise<DiscussionPlanHandoffResponse>((resolve, reject) => {
          streamCalls.push({ sessionId, onFrame, signal, resolve, reject });
        }),
    );

    const controllerRef = createRef<DiscussionRoomHandle>();
    const onSessionChange = vi.fn<(snapshot: DiscussionSessionSnapshot) => void>();
    const client = makeBaseRoomClient({ streamPlanHandoff });

    const { rerender } = render(
      <DiscussionRoom
        active
        activeWorkspaceId="ws-1"
        activeWorkspaceName="heterarchy"
        newSessionNonce={0}
        controllerRef={controllerRef}
        onSessionChange={onSessionChange}
        discussionClient={client}
      />,
    );

    const user = await startCompletedDiscussion();
    const initialSnapshot = onSessionChange.mock.calls.at(-1)?.[0];
    expect(initialSnapshot?.sessionId).toBe('disc-live-plan-1');
    if (initialSnapshot === undefined) {
      return;
    }

    await user.click(screen.getByTestId('discussion-start-planning-button'));
    await waitFor(() => {
      expect(streamCalls).toHaveLength(1);
    });
    const callA = streamCalls[0];
    expect(callA).toBeDefined();
    if (callA === undefined) {
      return;
    }
    expect(callA.signal?.aborted).toBe(false);

    // Switch to another project (App.tsx increments newSessionNonce).
    onSessionChange.mockClear();
    rerender(
      <DiscussionRoom
        active
        activeWorkspaceId="ws-2"
        activeWorkspaceName="other-project"
        newSessionNonce={1}
        controllerRef={controllerRef}
        onSessionChange={onSessionChange}
        discussionClient={client}
      />,
    );

    await screen.findByLabelText('공통 목표');
    expect(callA.signal?.aborted).toBe(false);
    expect(screen.queryByTestId('discussion-live-planning-inspector')).toBeNull();

    // Background frames continue accumulating without leaking into the other project.
    act(() => {
      callA.onFrame({
        kind: 'started',
        data: {
          sessionId: 'disc-live-plan-1',
          runId: 'run-bg-1',
          moderatorModel: 'gpt-6.2-sol',
          effect: 'high',
          turnCount: 3,
          citedPaths: ['src/renderer/App.tsx'],
          promptChars: 3100,
          startedAtMs: 1_700_000_000_000,
        },
      });
      callA.onFrame({
        kind: 'live_event',
        data: {
          sessionId: 'disc-live-plan-1',
          runId: 'run-bg-1',
          elapsedMs: 5100,
          event: {
            sequence: 1,
            eventType: 'item.completed',
            itemType: 'file_read',
            status: 'completed',
            actionKind: 'files',
            actionLabel: '백그라운드 파일 탐색',
            detail: 'src/renderer/App.tsx',
            reasoningSummary: null,
            textPreview: null,
          },
        },
      });
    });

    expect(callA.signal?.aborted).toBe(false);
    expect(onSessionChange).not.toHaveBeenCalled();
    expect(screen.queryByTestId('discussion-live-planning-inspector')).toBeNull();

    // Return to original discussion: simulate App.tsx cached restore followed by full getDiscussion refresh.
    const mockCompaction: DiscussionCompactionItem = {
      compactionId: 'cmp-1',
      roundIndex: 1,
      upToTurnSeq: 2,
      source: 'auto',
      headline: '1R 요약',
      summaryMarkdown: '핵심 합의 요약',
      promptChars: 500,
      promptBytes: 600,
      budgetChars: 4000,
      budgetBytes: 4000,
      anchoredTurnSeqs: [1, 2],
      omittedTurnSeqs: [],
      createdAtMs: 1_700_000_005_000,
    };
    act(() => {
      controllerRef.current?.restoreSession(initialSnapshot);
    });
    act(() => {
      controllerRef.current?.restoreSession({
        ...initialSnapshot,
        compactions: [mockCompaction],
      });
    });

    expect(callA.signal?.aborted).toBe(false);
    const restoredInspector = await screen.findByTestId('discussion-live-planning-inspector');
    expect(restoredInspector.textContent).toContain('GPT-6.2 Sol · High');
    expect(restoredInspector.textContent).toContain('백그라운드 파일 탐색');
    expect(restoredInspector.textContent).toContain('src/renderer/App.tsx');

    // Subsequent live events stream directly into the restored inspector.
    act(() => {
      callA.onFrame({
        kind: 'live_event',
        data: {
          sessionId: 'disc-live-plan-1',
          runId: 'run-bg-1',
          elapsedMs: 7400,
          event: {
            sequence: 2,
            eventType: 'item.updated',
            itemType: 'reasoning',
            status: 'in_progress',
            actionKind: 'thinking',
            actionLabel: '복귀 후 추론 지속',
            detail: '세션 레지스트리 검증',
            reasoningSummary: '복귀 이후에도 중단 없이 계획 수립을 이어갑니다.',
            textPreview: null,
          },
        },
      });
    });
    expect(within(restoredInspector).getByTestId('planning-live-reasoning').textContent).toContain(
      '복귀 이후에도 중단 없이 계획 수립을 이어갑니다.',
    );

    // Explicit Cancel DOES abort the active session's planning stream.
    await user.click(within(restoredInspector).getByTestId('discussion-cancel-planning-btn'));
    expect(callA.signal?.aborted).toBe(true);
    await waitFor(() => {
      expect(screen.queryByTestId('discussion-live-planning-inspector')).toBeNull();
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('completes plan handoff in background across another discussion without hijacking focus and restores completed draft + trace', async () => {
    interface PendingStreamCall {
      readonly sessionId: string;
      readonly onFrame: (frame: DiscussionPlanHandoffStreamFrame) => void;
      readonly signal: AbortSignal | undefined;
      readonly resolve: (resp: DiscussionPlanHandoffResponse) => void;
      readonly reject: (err: unknown) => void;
    }
    const streamCalls: PendingStreamCall[] = [];
    const streamPlanHandoff = vi.fn<NonNullable<DiscussionRoomClient['streamPlanHandoff']>>(
      (sessionId, _request, onFrame, signal) =>
        new Promise<DiscussionPlanHandoffResponse>((resolve, reject) => {
          streamCalls.push({ sessionId, onFrame, signal, resolve, reject });
        }),
    );
    const pushNotificationSpy = vi.spyOn(defaultNotificationCenterStore, 'pushIfNew');

    const controllerRef = createRef<DiscussionRoomHandle>();
    const onSessionChange = vi.fn<(snapshot: DiscussionSessionSnapshot) => void>();
    const client = makeBaseRoomClient({ streamPlanHandoff });

    render(
      <DiscussionRoom
        active
        activeWorkspaceId="ws-1"
        activeWorkspaceName="heterarchy"
        controllerRef={controllerRef}
        onSessionChange={onSessionChange}
        discussionClient={client}
      />,
    );

    const user = await startCompletedDiscussion();
    const snapshotA = onSessionChange.mock.calls.at(-1)?.[0];
    expect(snapshotA?.sessionId).toBe('disc-live-plan-1');
    if (snapshotA === undefined) {
      return;
    }

    await user.click(screen.getByTestId('discussion-start-planning-button'));
    await waitFor(() => {
      expect(streamCalls).toHaveLength(1);
    });
    const callA = streamCalls[0];
    if (callA === undefined) {
      return;
    }

    // Switch to another completed discussion session.
    const snapshotB: DiscussionSessionSnapshot = {
      ...snapshotA,
      sessionId: 'disc-other-2',
      requestId: 'req-other-2',
      title: '다른 프로젝트 토론',
      goal: '다른 프로젝트 아키텍처 점검',
      workspaceId: 'ws-2',
      workspaceName: 'other-project',
      planHistory: undefined,
    };
    act(() => {
      controllerRef.current?.restoreSession(snapshotB);
    });

    expect(callA.signal?.aborted).toBe(false);
    expect(screen.queryByTestId('discussion-live-planning-inspector')).toBeNull();

    // Starting and explicitly cancelling planning on disc-other-2 must NOT abort disc-live-plan-1.
    await user.click(await screen.findByTestId('discussion-start-planning-button'));
    await waitFor(() => {
      expect(streamCalls).toHaveLength(2);
    });
    const callB = streamCalls[1];
    expect(callB?.sessionId).toBe('disc-other-2');
    await user.click(await screen.findByTestId('discussion-cancel-planning-btn'));
    expect(callB?.signal?.aborted).toBe(true);
    expect(callA.signal?.aborted).toBe(false);

    // Complete disc-live-plan-1 in the background while viewing disc-other-2.
    onSessionChange.mockClear();
    pushNotificationSpy.mockClear();
    const backgroundPlan = makePlanResponse({
      planId: 'plan-bg-done-1',
      planTitle: '백그라운드 완료 계획서',
      planPrompt: '1. 백그라운드 레지스트리 상태 유지\n2. 복귀 시 즉시 초안·트레이스 복원',
    });

    act(() => {
      callA.onFrame({
        kind: 'started',
        data: {
          sessionId: 'disc-live-plan-1',
          runId: 'run-bg-done',
          moderatorModel: 'gpt-6.2-sol',
          effect: 'high',
          turnCount: 3,
          citedPaths: ['src/renderer/components/center/DiscussionRoom.tsx'],
          promptChars: 2900,
          startedAtMs: 1_700_000_000_000,
        },
      });
      callA.onFrame({
        kind: 'live_event',
        data: {
          sessionId: 'disc-live-plan-1',
          runId: 'run-bg-done',
          elapsedMs: 9200,
          event: {
            sequence: 1,
            eventType: 'item.completed',
            itemType: 'reasoning',
            status: 'completed',
            actionKind: 'thinking',
            actionLabel: '백그라운드 최종 정리',
            detail: '레지스트리 완료 저장',
            reasoningSummary: '백그라운드에서 수립한 추론 트레이스를 보존합니다.',
            textPreview: null,
          },
        },
      });
      callA.onFrame({ kind: 'done', data: backgroundPlan });
      callA.resolve(backgroundPlan);
    });

    await waitFor(() => {
      expect(pushNotificationSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          category: 'plan',
          tone: 'success',
          targetSessionId: 'disc-live-plan-1',
        }),
      );
    });
    // Must not hijack focus or render disc-live-plan-1's handoff panel inside disc-other-2.
    expect(onSessionChange).not.toHaveBeenCalled();
    expect(screen.queryByTestId('discussion-handoff-panel')).toBeNull();

    // Return to disc-live-plan-1 with stale cached snapshot (no planHistory yet), then follow-up refresh.
    const staleCachedA: DiscussionSessionSnapshot = {
      ...snapshotA,
      planHistory: undefined,
    };
    const refreshedFullA: DiscussionSessionSnapshot = {
      ...snapshotA,
      planHistory: undefined,
      compactions: [
        {
          compactionId: 'cmp-bg-1',
          roundIndex: 1,
          upToTurnSeq: 2,
          source: 'auto',
          headline: '요약',
          summaryMarkdown: '요약 본문',
          promptChars: 300,
          promptBytes: 350,
          budgetChars: 3000,
          budgetBytes: 3000,
          anchoredTurnSeqs: [1],
          omittedTurnSeqs: [],
          createdAtMs: 1_700_000_009_000,
        },
      ],
    };
    act(() => {
      controllerRef.current?.restoreSession(staleCachedA);
    });
    act(() => {
      controllerRef.current?.restoreSession(refreshedFullA);
    });

    const handoffPanel = await screen.findByTestId('discussion-handoff-panel');
    expect(handoffPanel.textContent).toContain('백그라운드 완료 계획서');
    const traceBtn = within(handoffPanel).getByTestId('toggle-planning-trace-btn');
    await user.click(traceBtn);
    const tracePanel = await within(handoffPanel).findByTestId('planning-trace-panel');
    expect(tracePanel.textContent).toContain('백그라운드에서 수립한 추론 트레이스를 보존합니다.');
    expect(tracePanel.textContent).toContain('백그라운드 최종 정리');
  });

  it('surfaces background failure on return across follow-up restoreSession and cancels all in-flight runs on unmount', async () => {
    interface PendingStreamCall {
      readonly signal: AbortSignal | undefined;
      readonly reject: (err: unknown) => void;
    }
    const streamCalls: PendingStreamCall[] = [];
    const streamPlanHandoff = vi.fn<NonNullable<DiscussionRoomClient['streamPlanHandoff']>>(
      (_sessionId, _request, _onFrame, signal) =>
        new Promise<DiscussionPlanHandoffResponse>((_resolve, reject) => {
          streamCalls.push({ signal, reject });
        }),
    );

    const controllerRef = createRef<DiscussionRoomHandle>();
    const onSessionChange = vi.fn<(snapshot: DiscussionSessionSnapshot) => void>();
    const client = makeBaseRoomClient({ streamPlanHandoff });

    const { rerender, unmount } = render(
      <DiscussionRoom
        active
        activeWorkspaceId="ws-1"
        activeWorkspaceName="heterarchy"
        newSessionNonce={0}
        controllerRef={controllerRef}
        onSessionChange={onSessionChange}
        discussionClient={client}
      />,
    );

    const user = await startCompletedDiscussion();
    const snapshotA = onSessionChange.mock.calls.at(-1)?.[0];
    if (snapshotA === undefined) {
      return;
    }

    await user.click(screen.getByTestId('discussion-start-planning-button'));
    await waitFor(() => {
      expect(streamCalls).toHaveLength(1);
    });

    // Switch to another project and reject in background.
    rerender(
      <DiscussionRoom
        active
        activeWorkspaceId="ws-2"
        activeWorkspaceName="other-project"
        newSessionNonce={1}
        controllerRef={controllerRef}
        onSessionChange={onSessionChange}
        discussionClient={client}
      />,
    );
    await screen.findByLabelText('공통 목표');

    act(() => {
      streamCalls[0]?.reject(new Error('중재자 실행 시간 초과'));
    });
    // Error must not leak into the other project's screen.
    await Promise.resolve();
    expect(screen.queryByRole('alert')).toBeNull();

    // Return with cached snapshot + follow-up refresh: error must remain visible.
    act(() => {
      controllerRef.current?.restoreSession(snapshotA);
    });
    act(() => {
      controllerRef.current?.restoreSession({
        ...snapshotA,
        compactions: [
          {
            compactionId: 'cmp-err-1',
            roundIndex: 1,
            upToTurnSeq: 2,
            source: 'auto',
            headline: '요약',
            summaryMarkdown: '본문',
            promptChars: 200,
            promptBytes: 250,
            budgetChars: 2000,
            budgetBytes: 2000,
            anchoredTurnSeqs: [1],
            omittedTurnSeqs: [],
            createdAtMs: 1_700_000_010_000,
          },
        ],
      });
    });

    const alertEl = await screen.findByRole('alert');
    expect(alertEl.textContent).toContain('중재자 실행 시간 초과');

    // Retry starts a new run, survives switching away, and aborts cleanly on full unmount.
    await user.click(within(alertEl).getByRole('button'));
    await waitFor(() => {
      expect(streamCalls).toHaveLength(2);
    });
    const secondCall = streamCalls[1];
    expect(secondCall?.signal?.aborted).toBe(false);

    rerender(
      <DiscussionRoom
        active
        activeWorkspaceId="ws-3"
        activeWorkspaceName="third-project"
        newSessionNonce={2}
        controllerRef={controllerRef}
        onSessionChange={onSessionChange}
        discussionClient={client}
      />,
    );
    expect(secondCall?.signal?.aborted).toBe(false);

    unmount();
    expect(secondCall?.signal?.aborted).toBe(true);
  });
});
