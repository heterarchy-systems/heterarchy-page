import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  parseSwarmRevision,
  parseSwarmRunId,
  parseWorkspaceId,
} from '../../src/shared/ids';
import App from '../../src/renderer/App';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { readSseFrames } from '../../src/renderer/api/sseParser';
import type {
  ConsoleChatLiveEvent,
  ConsoleChatRequest,
  ConsoleChatResponse,
  SwarmRun,
  SwarmRunInspection,
} from '../../src/renderer/api/types';
import { dispatchConsoleChatWithLiveStatus } from '../../src/renderer/components/center/chatThreadIsolation';
import { executeSwarmRunShutdown } from '../../src/renderer/components/center/executionRunControl';
import { CoalescedWorkspaceRefresher } from '../../src/renderer/components/center/realtimeWorkspaceSync';
import type { DraftThreadTurn } from '../../src/renderer/components/center/scheduledNavigation';
import { ThreadSubmissionRegistry } from '../../src/renderer/components/center/threadSubmissionRegistry';
import type { SwarmRunView } from '../../src/renderer/components/types/uiModels';
import {
  NotificationCenterStore,
  type NotificationPubSubTransport,
} from '../../src/renderer/stores/notificationCenterStore';

interface PendingChatStream {
  readonly threadId: string;
  readonly signal: AbortSignal | undefined;
  readonly emit: (event: ConsoleChatLiveEvent) => void;
  readonly resolve: (reply: string) => void;
  readonly reject: (error: Error) => void;
}

function makeLiveEvent(
  sequence: number,
  actionLabel: string,
  detail: string | null,
  textPreview: string | null,
): ConsoleChatLiveEvent {
  return {
    sequence,
    eventType: 'item.updated',
    itemType: 'agent_message',
    status: 'in_progress',
    actionKind: 'writing',
    actionLabel,
    detail,
    reasoningSummary: null,
    textPreview,
  };
}

function makeChatResponse(threadId: string, reply: string): ConsoleChatResponse {
  return {
    turnId: `turn-${threadId}`,
    threadId,
    reply,
    modelId: 'gpt-5.4',
    provider: 'codex',
    effect: 'medium',
    fastMode: false,
    latencyMs: 42,
    createdAtMs: Date.now(),
    executionStatus: 'completed',
    errorCode: null,
    reasoningSummary: null,
    events: [],
    messages: [],
  };
}

function makeAbortedSwarmRun(
  wsId: ReturnType<typeof parseWorkspaceId>,
  runId: ReturnType<typeof parseSwarmRunId>,
): SwarmRun {
  return {
    swarmRunId: runId,
    workspaceId: wsId,
    title: 'Swarm A',
    state: 'ABORTED',
    mode: { kind: 'STANDALONE', hybridTarget: null },
    maxMembers: 4,
    maxSpawnDepth: 2,
    maxTotalTurns: 24,
    totalTurnsUsed: 1,
    requiredVerifierQuorum: 1,
    allowWorkerAllMention: true,
    baselineCommitOid: 'a'.repeat(40),
    baselineTreeBlake3Hex: 'b'.repeat(64),
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    stallNudgeCount: 0,
    settlementRequestId: null,
    revision: parseSwarmRevision(2),
    createdAtMs: 1,
    updatedAtMs: 2,
    replayed: false,
  };
}

describe('Multi-thread submission isolation, Shutdown cleanup, and SSE lifecycle contracts', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('unlocks + New Chat, DAG/Swarm controls, and concurrent submissions while another thread is actively streaming', async () => {
    const user = userEvent.setup();
    const pendingByThread = new Map<string, PendingChatStream>();
    const submittedThreads: string[] = [];

    const client = new GatewayClient({
      fetchImpl: () => Promise.resolve(new Response('{}', { status: 200 })),
    });
    vi.spyOn(client, 'sendConsoleChatStream').mockImplementation(
      (
        request: ConsoleChatRequest,
        onLiveEvent?: (event: ConsoleChatLiveEvent) => void,
        signal?: AbortSignal,
      ) =>
        new Promise<ConsoleChatResponse>((resolve, reject) => {
          submittedThreads.push(request.threadId);
          const onAbort = (): void => {
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          };
          signal?.addEventListener('abort', onAbort, { once: true });
          pendingByThread.set(request.threadId, {
            threadId: request.threadId,
            signal,
            emit: (event) => onLiveEvent?.(event),
            resolve: (reply) => {
              signal?.removeEventListener('abort', onAbort);
              resolve(makeChatResponse(request.threadId, reply));
            },
            reject: (err) => {
              signal?.removeEventListener('abort', onAbort);
              reject(err);
            },
          });
        }),
    );

    render(<App client={client} skipInitialFetch />);

    // 1. Submit Thread A from initial empty view
    const input = screen.getByRole('textbox');
    await user.type(input, 'Thread A prompt');
    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(submittedThreads).toHaveLength(1);
    });
    const threadAId = submittedThreads[0];
    if (threadAId === undefined) {
      throw new Error('Expected Thread A ID');
    }

    // Stop button appears on Thread A while running
    expect(screen.getByTestId('composer-stop-button')).toBeDefined();

    // Emit live SSE status on Thread A
    act(() => {
      pendingByThread
        .get(threadAId)
        ?.emit(makeLiveEvent(1, 'Analyzing Thread A', 'step 1', 'Thread A live preview token'));
    });
    expect(screen.getByText(/Thread A live preview token/)).toBeDefined();

    // 2. Click '+' New Chat button in sidebar while Thread A is still running
    const newChatButtons = screen.getAllByRole('button', { name: /새 채팅|New chat/i });
    const sidebarNewChatBtn = newChatButtons.at(-1);
    if (sidebarNewChatBtn === undefined) {
      throw new Error('Expected New Chat button');
    }
    await user.click(sidebarNewChatBtn);

    // Bug A fixed: Stop button MUST NOT appear on '+' New Chat, and Thread A live status MUST NOT bleed
    expect(screen.queryByTestId('composer-stop-button')).toBeNull();
    expect(screen.queryByText(/Thread A live preview token/)).toBeNull();

    // Bug B fixed: Both header studio toggles and DAG/Swarm composer controls MUST be unlocked
    expect(screen.getByTestId('header-toggle-dag-studio')).toBeDefined();
    expect(screen.getByTestId('header-toggle-swarm-studio')).toBeDefined();
    const swarmModeBtn = document.querySelector<HTMLButtonElement>(
      'button[data-execution-mode="swarm"]',
    );
    expect(swarmModeBtn).not.toBeNull();
    if (swarmModeBtn !== null) {
      await user.click(swarmModeBtn);
    }
    const swarmModelGroup = screen.getByRole('group', { name: /Swarm/i });
    const swarmModelButtons = Array.from(swarmModelGroup.querySelectorAll('button'));
    expect(swarmModelButtons.length).toBeGreaterThanOrEqual(4);
    expect(swarmModelButtons.every((btn) => !btn.disabled)).toBe(true);

    const dagModeBtn = document.querySelector<HTMLButtonElement>(
      'button[data-execution-mode="dag"]',
    );
    expect(dagModeBtn).not.toBeNull();
    if (dagModeBtn !== null) {
      await user.click(dagModeBtn);
    }
    const dagModelGroup = screen.getByRole('group', { name: /DAG/i });
    const dagModelButtons = Array.from(dagModelGroup.querySelectorAll('button'));
    expect(dagModelButtons.length).toBeGreaterThanOrEqual(4);
    expect(dagModelButtons.every((btn) => !btn.disabled)).toBe(true);

    // Switch back to chat mode and submit Thread B concurrently while Thread A is STILL running
    const chatModeBtn = document.querySelector<HTMLButtonElement>(
      'button[data-execution-mode="chat"]',
    );
    if (chatModeBtn !== null) {
      await user.click(chatModeBtn);
    }
    const newInput = screen.getByRole('textbox');
    await user.type(newInput, 'Thread B concurrent prompt');
    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(submittedThreads).toHaveLength(2);
    });
    const threadBId = submittedThreads[1];
    if (threadBId === undefined) {
      throw new Error('Expected Thread B ID');
    }
    expect(threadBId).not.toBe(threadAId);
    expect(screen.getByTestId('composer-stop-button')).toBeDefined();

    // Cancelling Thread B aborts ONLY Thread B; Thread A stays active and running!
    await user.click(screen.getByTestId('composer-stop-button'));
    expect(pendingByThread.get(threadBId)?.signal?.aborted).toBe(true);
    expect(pendingByThread.get(threadAId)?.signal?.aborted).toBe(false);
    expect(screen.queryByTestId('composer-stop-button')).toBeNull();

    // Switching back to Thread A restores Thread A's Stop button and live status
    const threadARow = screen.getByTestId(`sidebar-recent-thread-${threadAId}`);
    await user.click(within(threadARow).getByRole('button', { name: /Thread A prompt/i }));
    expect(screen.getByTestId('composer-stop-button')).toBeDefined();
    expect(screen.getByText(/Thread A live preview token/)).toBeDefined();

    // Resolve Thread A -> stop button clears cleanly
    act(() => {
      pendingByThread.get(threadAId)?.resolve('Thread A final answer');
    });
    await waitFor(() => {
      expect(screen.queryByTestId('composer-stop-button')).toBeNull();
    });
  });

  it('executeSwarmRunShutdown aborts only the matching local controller and clears draft submitting state even when aborted', async () => {
    const wsId = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
    const runA = parseSwarmRunId('22222222-2222-4222-8222-222222222222');
    const registry = new ThreadSubmissionRegistry();

    const ctrlA = registry.begin({ threadId: 'thread-swarm-a', mode: 'swarm', swarmRunId: runA });
    const ctrlB = registry.begin({ threadId: 'thread-chat-b', mode: 'chat' });
    expect(ctrlA).not.toBeNull();
    expect(ctrlB).not.toBeNull();
    registry.updateLiveChatStatus('thread-chat-b', () => ({
      actionLabel: 'Thinking',
      detail: 'b',
      textPreview: 'chat-b-live',
    }));

    let drafts: readonly DraftThreadTurn[] = [
      {
        threadId: 'thread-swarm-a',
        workspaceId: wsId,
        title: 'Swarm A',
        promptText: 'run a',
        attachedSkillIds: [],
        assistantIntro: '',
        microActions: [],
        executionMode: 'swarm',
        swarmRunId: runA,
        awaitingReply: true,
        messages: [
          {
            id: 'u-a',
            role: 'user',
            content: 'run a',
            orchestrationCard: {
              kind: 'native_run',
              mode: 'swarm',
              runId: runA,
              title: 'Swarm A',
              agentCount: 2,
              topologyLabelKey: 'swarm.liveSync.swarmTopology',
              modelLabel: 'gpt-5.4',
              effectLabel: 'high',
              state: 'ACTIVE',
              agents: [],
            },
          },
        ],
      },
      {
        threadId: 'thread-chat-b',
        workspaceId: wsId,
        title: 'Chat B',
        promptText: 'chat b',
        attachedSkillIds: [],
        assistantIntro: '',
        microActions: [],
        awaitingReply: true,
        messages: [{ id: 'u-b', role: 'user', content: 'chat b' }],
      },
    ];

    const abortedRun = makeAbortedSwarmRun(wsId, runA);
    const client = new GatewayClient({
      fetchImpl: () => Promise.resolve(new Response('{}', { status: 200 })),
    });
    vi.spyOn(client, 'abortSwarmRun').mockResolvedValue(abortedRun);
    const inspection: SwarmRunInspection = {
      run: abortedRun,
      channels: [],
      members: [],
      subscriptions: [],
      pendingDoorbells: [],
      verificationPanel: null,
      verdicts: [],
    };
    vi.spyOn(client, 'inspectSwarmRun').mockResolvedValue(inspection);
    vi.spyOn(client, 'listSwarmMessages').mockResolvedValue({
      messages: [],
      nextAfterSequence: null,
      hasMore: false,
    });

    const outcome = await executeSwarmRunShutdown({
      targetSwarmRunId: runA,
      workspaceId: wsId,
      gatewayOnline: true,
      client,
      submissionRegistry: registry,
      knownProfiles: () => [],
      refreshProfiles: () => Promise.resolve([]),
      mapInspection: (insp): SwarmRunView => ({
        swarmRunId: insp.run.swarmRunId,
        workspaceId: insp.run.workspaceId,
        title: insp.run.title,
        state: insp.run.state,
        requiredVerifierQuorum: insp.run.requiredVerifierQuorum,
        totalTurnsUsed: insp.run.totalTurnsUsed,
        maxTotalTurns: insp.run.maxTotalTurns,
        committedSeenWatermark: 0,
        members: [],
        messages: [],
        verdicts: [],
        convergedCommitOid: null,
        convergedTreeBlake3Hex: null,
        convergedDiffDigestHex: null,
        settlementId: null,
        settledFileCount: null,
        outboxSequence: null,
      }),
      setDraftThreads: (updater) => {
        drafts = updater(drafts);
      },
      onUpsertSwarmRun: () => undefined,
      onGateError: () => undefined,
      onReloadWorkspace: () => undefined,
    });

    expect(outcome).toEqual({ kind: 'confirmed_aborted' });
    expect(ctrlA?.signal.aborted).toBe(true);
    expect(registry.isThreadSubmitting('thread-swarm-a')).toBe(false);
    expect(drafts[0]?.awaitingReply).toBe(false);
    expect(drafts[0]?.messages?.[0]?.orchestrationCard?.state).toBe('ABORTED');

    // Concurrent Thread B must remain completely unaffected.
    expect(ctrlB?.signal.aborted).toBe(false);
    expect(registry.isThreadSubmitting('thread-chat-b')).toBe(true);
    expect(registry.getLiveChatStatus('thread-chat-b')?.textPreview).toBe('chat-b-live');
    expect(drafts[1]?.awaitingReply).toBe(true);

    // Calling complete() in finally after abort is safe and never clobbers a restarted controller.
    const restartedCtrlA = registry.begin({ threadId: 'thread-swarm-a', mode: 'swarm' });
    expect(restartedCtrlA).not.toBeNull();
    if (ctrlA !== null) {
      expect(registry.complete('thread-swarm-a', ctrlA)).toBe(false);
    }
    expect(registry.isThreadSubmitting('thread-swarm-a')).toBe(true);
    if (restartedCtrlA !== null) {
      expect(registry.complete('thread-swarm-a', restartedCtrlA)).toBe(true);
    }
    expect(registry.isThreadSubmitting('thread-swarm-a')).toBe(false);
  });

  it('isolates per-thread liveChatStatus during concurrent chat streams', async () => {
    const registry = new ThreadSubmissionRegistry();
    const pending = new Map<
      string,
      {
        readonly emit: (ev: ConsoleChatLiveEvent) => void;
        readonly finish: () => void;
      }
    >();

    const client = new GatewayClient({
      fetchImpl: () => Promise.resolve(new Response('{}', { status: 200 })),
    });
    vi.spyOn(client, 'sendConsoleChatStream').mockImplementation(
      (req, onLiveEvent) =>
        new Promise<ConsoleChatResponse>((resolve) => {
          pending.set(req.threadId, {
            emit: (ev) => onLiveEvent?.(ev),
            finish: () => resolve(makeChatResponse(req.threadId, `done-${req.threadId}`)),
          });
        }),
    );

    const ctrlA = new AbortController();
    const ctrlB = new AbortController();
    const baseReq = {
      workspaceId: null,
      workspaceName: '',
      message: 'hi',
      modelId: 'gpt-5.4',
      provider: 'codex',
      effect: 'medium',
      fastMode: false,
      attachedSkills: [] as const,
      approval_mode: 'workspace-write' as const,
    };

    const pA = dispatchConsoleChatWithLiveStatus({
      client,
      request: { ...baseReq, threadId: 't-a' },
      signal: ctrlA.signal,
      updateLiveChatStatus: (tid, updater) => registry.updateLiveChatStatus(tid, updater),
    });
    const pB = dispatchConsoleChatWithLiveStatus({
      client,
      request: { ...baseReq, threadId: 't-b' },
      signal: ctrlB.signal,
      updateLiveChatStatus: (tid, updater) => registry.updateLiveChatStatus(tid, updater),
    });

    pending.get('t-a')?.emit(makeLiveEvent(1, 'A1', null, 'preview-A'));
    pending.get('t-b')?.emit(makeLiveEvent(1, 'B1', null, 'preview-B'));
    pending.get('t-a')?.emit(makeLiveEvent(2, 'A2', 'tool', null));

    expect(registry.getLiveChatStatus('t-a')).toEqual({
      actionLabel: 'A2',
      detail: 'tool',
      textPreview: 'preview-A',
    });
    expect(registry.getLiveChatStatus('t-b')).toEqual({
      actionLabel: 'B1',
      detail: null,
      textPreview: 'preview-B',
    });

    pending.get('t-b')?.finish();
    await pB;
    expect(registry.getLiveChatStatus('t-b')).toBeNull();
    expect(registry.getLiveChatStatus('t-a')?.textPreview).toBe('preview-A');

    pending.get('t-a')?.finish();
    await pA;
    expect(registry.getLiveChatStatus('t-a')).toBeNull();
  });

  it('stops readSseFrames mid-chunk on abort and rejects aborted sendConsoleChatStream with AbortError', async () => {
    const encoder = new TextEncoder();
    const chunk = encoder.encode('event: one\ndata: first\n\nevent: two\ndata: second\n\n');
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(chunk);
        controller.close();
      },
    });
    const abortCtrl = new AbortController();
    const yielded: string[] = [];
    for await (const frame of readSseFrames(body, abortCtrl.signal)) {
      yielded.push(frame.data);
      abortCtrl.abort();
    }
    expect(yielded).toEqual(['first']);

    // Aborted sendConsoleChatStream must throw AbortError, never 502 STREAM_ENDED_WITHOUT_FINAL.
    const chatAbort = new AbortController();
    const sseBody = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `event: cli_event\ndata: ${JSON.stringify({
              sequence: 1,
              event_type: 'item.updated',
              item_type: 'agent_message',
              status: 'in_progress',
              action_kind: 'writing',
              action_label: 'Running',
              detail: null,
              reasoning_summary: null,
              text_preview: 'partial',
            })}\n\n`,
          ),
        );
      },
    });
    const client = new GatewayClient({
      fetchImpl: () =>
        Promise.resolve(
          new Response(sseBody, {
            status: 200,
            headers: { 'content-type': 'text/event-stream' },
          }),
        ),
    });

    await expect(
      client.sendConsoleChatStream(
        {
          threadId: 't-abort',
          workspaceId: null,
          workspaceName: '',
          message: 'hello',
          modelId: 'gpt-5.4',
          provider: 'codex',
          effect: 'medium',
          fastMode: false,
          attachedSkills: [],
          approval_mode: 'workspace-write',
        },
        () => {
          chatAbort.abort();
        },
        chatAbort.signal,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('coalesces SSE state_changed bursts into singleflight workspace refreshes and aborts prior PubSub on reconnect', async () => {
    vi.useFakeTimers();
    const refresher = new CoalescedWorkspaceRefresher(100);
    const startedSignals: AbortSignal[] = [];
    const resolvers: (() => void)[] = [];

    const run = (signal: AbortSignal): Promise<void> => {
      startedSignals.push(signal);
      if (startedSignals.length === 1) {
        return new Promise<void>((resolve) => {
          resolvers.push(resolve);
        });
      }
      return Promise.resolve();
    };

    // Burst of 5 SSE events within debounce window collapses into 1 refresh
    for (let i = 0; i < 5; i += 1) {
      refresher.schedule('ws-1', run);
    }
    await vi.advanceTimersByTimeAsync(100);
    expect(startedSignals).toHaveLength(1);
    expect(startedSignals[0]?.aborted).toBe(false);

    // Events arriving while refresh #1 is in-flight schedule exactly 1 trailing rerun
    refresher.schedule('ws-1', run);
    refresher.schedule('ws-1', run);
    resolvers[0]?.();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(100);
    expect(startedSignals).toHaveLength(2);

    // Switching workspace cancels pending/in-flight work immediately
    let ws2Started = false;
    refresher.schedule('ws-1', (sig) => {
      startedSignals.push(sig);
      return new Promise<void>(() => undefined);
    });
    await vi.advanceTimersByTimeAsync(100);
    const activeWs1Signal = startedSignals[2];
    expect(activeWs1Signal?.aborted).toBe(false);
    refresher.schedule('ws-2', () => {
      ws2Started = true;
      return Promise.resolve();
    });
    expect(activeWs1Signal?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(ws2Started).toBe(true);
    refresher.cancel();

    // NotificationCenterStore.connectPubSub aborts any prior active stream on reconnect
    const notifStore = new NotificationCenterStore();
    const pubsubSignals: (AbortSignal | undefined)[] = [];
    const makeTransport = (): NotificationPubSubTransport => ({
      listConsoleNotifications: () =>
        Promise.resolve({
          items: [],
          unreadCount: 0,
          redisConnected: true,
          channel: 'notifications',
          retentionDays: 7,
        }),
      publishConsoleNotification: () => Promise.reject(new Error('unused')),
      markConsoleNotificationRead: () => Promise.reject(new Error('unused')),
      markAllConsoleNotificationsRead: () => Promise.reject(new Error('unused')),
      deleteConsoleNotification: () => Promise.reject(new Error('unused')),
      clearConsoleNotifications: () => Promise.reject(new Error('unused')),
      streamConsoleNotifications: (_onEvent, signal) => {
        pubsubSignals.push(signal);
        return new Promise<void>((resolve) => {
          signal?.addEventListener('abort', () => resolve(), { once: true });
        });
      },
    });

    const cleanup1 = notifStore.connectPubSub(makeTransport());
    const cleanup2 = notifStore.connectPubSub(makeTransport());
    expect(pubsubSignals).toHaveLength(2);
    expect(pubsubSignals[0]?.aborted).toBe(true);
    expect(pubsubSignals[1]?.aborted).toBe(false);
    cleanup1();
    expect(pubsubSignals[1]?.aborted).toBe(false);
    cleanup2();
    expect(pubsubSignals[1]?.aborted).toBe(true);
  });
});
