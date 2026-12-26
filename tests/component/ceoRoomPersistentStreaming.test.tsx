import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  streamCeoRoomMessage,
  type CeoChatMessageItem,
  type CeoRoomResponse,
  type CeoRoomStreamCallbacks,
} from '../../src/renderer/api/ceoRoomClient';
import type { NativeOrganizationLedger } from '../../src/renderer/api/nativeOrganizationTypes';
import type { MountedMcpReceiptItem, RunMcpExecutionReceipt } from '../../src/renderer/api/types/mcpReceipt';
import { CeoChatPanel } from '../../src/renderer/components/center/organization/ceo/CeoChatPanel';
import { useCeoExecutiveRoom } from '../../src/renderer/components/center/organization/ceo/useCeoExecutiveRoom';
import { CeoRoomStore, type CeoRoomTransport } from '../../src/renderer/stores/ceoRoomStore';
import { decodeNativeOrganizationLedger } from '../../src/renderer/api/nativeOrganizationDecoders';
import { ledgerWire } from '../fixtures/nativeOrganizationWire';

const ORG_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const WORKSPACE_ID = '11111111-1111-4111-8111-111111111111';
const GATEWAY_URL = 'http://127.0.0.1:7979';

const CONNECTED_SERVER: MountedMcpReceiptItem = {
  serverId: 'sky-backcraft',
  transport: 'streamable_http',
  accessClass: 'write_capable',
  readOnlyTools: false,
  bridged: true,
  warmRunning: true,
  initialized: true,
  toolsCount: 14,
  availableTools: ['portfolio_overview', 'live_status'],
  lastError: null,
};

const FINAL_RECEIPT: RunMcpExecutionReceipt = {
  servers: [
    {
      ...CONNECTED_SERVER,
      toolCallsOk: 2,
      toolCallsFailed: 0,
      toolsCalled: ['portfolio_overview', 'live_status'],
    },
  ],
};

function makeLedger(): NativeOrganizationLedger {
  return decodeNativeOrganizationLedger(
    ledgerWire({
      organization: {
        organizationId: ORG_ID,
        workspaceId: WORKSPACE_ID,
      },
      teams: [],
    }),
    ORG_ID,
  );
}

function makeRoom(messages: readonly CeoChatMessageItem[]): CeoRoomResponse {
  return {
    organization_id: ORG_ID,
    orchestrator: {
      profile_id: 'prof-ceo',
      display_name: 'CEO Orchestrator',
      cli_engine: 'codex',
      model_id: 'gpt-6.2-astra',
      reasoning_effort: 'high',
      persona_skill_id: null,
    },
    reports: [],
    messages,
  };
}

function CeoRoomHarness({ store }: { readonly store: CeoRoomStore }) {
  const ledger = makeLedger();
  const state = useCeoExecutiveRoom({
    organizationId: ORG_ID,
    workspaceId: WORKSPACE_ID,
    gatewayUrl: GATEWAY_URL,
    store,
  });
  return (
    <CeoChatPanel
      ledger={ledger}
      profiles={[]}
      orchestratorSummary={state.room?.orchestrator ?? null}
      messages={state.room?.messages ?? []}
      pendingUserMessage={state.pendingUserMessage}
      liveStatus={state.liveStatus}
      liveMountedMcpServers={state.liveMountedMcpServers}
      liveMcpCalls={state.liveMcpCalls}
      loading={state.loading}
      sending={state.sending}
      clearing={state.clearing}
      actionError={state.actionError}
      readOnly={false}
      draft={state.draft}
      composerFocusNonce={0}
      focused={false}
      onChangeDraft={state.setDraft}
      onToggleFocus={() => undefined}
      onSendMessage={state.sendMessage}
      onAbortSend={state.abortSend}
      onClearMessages={state.clearMessages}
      onDismissActionError={state.dismissActionError}
    />
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('CEO Executive Room persistent background SSE streaming & MCP proof', () => {
  it('keeps in-flight SSE stream alive across unmount/remount, streams progressive text + MCP proof, and retains persisted mcpReceipt', async () => {
    const user = userEvent.setup();
    let capturedSignal: AbortSignal | undefined;
    let resolveStream: ((room: CeoRoomResponse) => void) | null = null;
    let onStartedRef: CeoRoomStreamCallbacks['onStarted'];
    let onLiveEventRef: CeoRoomStreamCallbacks['onLiveEvent'];

    const initialRoom = makeRoom([]);
    let currentRoom = initialRoom;
    const store = new CeoRoomStore({
      fetchRoom: vi.fn(() => Promise.resolve(currentRoom)),
      streamMessage: vi.fn<CeoRoomTransport['streamMessage']>((_orgId, _body, callbacks, options) => {
        capturedSignal = options?.signal;
        onStartedRef = callbacks?.onStarted;
        onLiveEventRef = callbacks?.onLiveEvent;
        return new Promise<CeoRoomResponse>((resolve) => {
          resolveStream = resolve;
        });
      }),
      clearMessages: vi.fn(() => Promise.resolve(initialRoom)),
    });

    const first = render(<CeoRoomHarness store={store} />);
    await waitFor(() => {
      expect(screen.getByTestId('ceo-chat-composer-textarea')).toBeTruthy();
    });

    await user.type(screen.getByTestId('ceo-chat-composer-textarea'), '현재 업비트 포트폴리오를 점검해 줘');
    await user.click(screen.getByTestId('ceo-chat-send-button'));

    await waitFor(() => {
      expect(resolveStream).not.toBeNull();
    });
    expect(capturedSignal?.aborted).toBe(false);

    act(() => {
      onStartedRef?.({
        organization_id: ORG_ID,
        run_id: 'ceo-run-1',
        provider: 'codex',
        model_id: 'gpt-6.2-astra',
        effect: 'high',
        workspace_bound: true,
        mounted_mcp_servers: [CONNECTED_SERVER],
      });
      onLiveEventRef?.({
        sequence: 1,
        eventType: 'mcp_bridge',
        itemType: 'mcp__sky-backcraft__portfolio_overview',
        status: 'completed',
        actionKind: 'tool',
        actionLabel: 'MCP 도구 실행',
        detail: 'portfolio_overview ok',
        reasoningSummary: null,
        textPreview: '실시간 포트폴리오 점검 중입니다...',
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('ceo-chat-live-stream')).toBeTruthy();
      expect(screen.getByTestId('mcp-proof-server-sky-backcraft').getAttribute('data-mcp-status')).toBe('connected');
      expect(screen.getByTestId('ceo-chat-live-stream').textContent).toContain('실시간 포트폴리오 점검 중입니다');
    });

    // Navigate away (unmount component) while SSE turn is still in-flight!
    first.unmount();
    expect(capturedSignal?.aborted).toBe(false);

    // Complete SSE stream while navigated away.
    const completedRoom = makeRoom([
      {
        message_id: 'm-user-1',
        role: 'user',
        content: '현재 업비트 포트폴리오를 점검해 줘',
        author_label: '오너',
        created_at_ms: 1_000,
        model_receipt: null,
        mcp_receipt: null,
      },
      {
        message_id: 'm-ceo-1',
        role: 'assistant',
        content: '포트폴리오 점검이 완료되었습니다. KRW 잔고와 오픈 포지션이 정상입니다.',
        author_label: 'Astra',
        created_at_ms: 2_000,
        model_receipt: 'codex · gpt-6.2-astra',
        mcp_receipt: FINAL_RECEIPT,
      },
    ]);
    currentRoom = completedRoom;
    act(() => {
      resolveStream?.(completedRoom);
    });

    // Remount CEO Executive Room and confirm persisted reply + verified MCP proof appear immediately.
    render(<CeoRoomHarness store={store} />);
    await waitFor(() => {
      expect(screen.getByText(/포트폴리오 점검이 완료되었습니다/)).toBeTruthy();
      const badge = screen.getByTestId('mcp-proof-server-sky-backcraft');
      expect(badge.getAttribute('data-mcp-status')).toBe('connected');
      expect(badge.textContent).toContain('sky-backcraft');
      expect(badge.textContent).toContain('2');
    });
  });

  it('aborts an in-flight CEO stream only on explicit Stop button click and falls back to non-streaming POST on HTTP 404', async () => {
    const user = userEvent.setup();
    let capturedSignal: AbortSignal | undefined;

    const store = new CeoRoomStore({
      fetchRoom: vi.fn(() => Promise.resolve(makeRoom([]))),
      streamMessage: vi.fn<CeoRoomTransport['streamMessage']>((_orgId, _body, _callbacks, options) => {
        capturedSignal = options?.signal;
        return new Promise<CeoRoomResponse>((_resolve, reject) => {
          options?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      }),
      clearMessages: vi.fn(() => Promise.resolve(makeRoom([]))),
    });

    render(<CeoRoomHarness store={store} />);
    await user.type(await screen.findByTestId('ceo-chat-composer-textarea'), '장기 점검 시작');
    await user.click(screen.getByTestId('ceo-chat-send-button'));

    const stopBtn = await screen.findByTestId('ceo-chat-stop-button');
    expect(capturedSignal?.aborted).toBe(false);
    await user.click(stopBtn);
    expect(capturedSignal?.aborted).toBe(true);

    // Wire-level 404 fallback test for streamCeoRoomMessage.
    const calledPaths: string[] = [];
    const fallbackRoom = makeRoom([
      {
        message_id: 'm-fb-1',
        role: 'assistant',
        content: 'fallback reply',
        author_label: 'Astra',
        created_at_ms: 3_000,
        model_receipt: 'codex',
        mcp_receipt: null,
      },
    ]);
    const fetchMock = vi.fn<typeof fetch>((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      calledPaths.push(new URL(url).pathname);
      if (url.endsWith('/messages/stream')) {
        return Promise.resolve(new Response('not found', { status: 404 }));
      }
      return Promise.resolve(
        new Response(JSON.stringify(fallbackRoom), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    });

    vi.stubGlobal('fetch', fetchMock);
    const result = await streamCeoRoomMessage(
      ORG_ID,
      { content: 'fallback check', workspace_id: WORKSPACE_ID },
      undefined,
      { gatewayUrl: GATEWAY_URL },
    );
    expect(calledPaths).toEqual([
      `/diagnostics/console/organizations/${ORG_ID}/ceo-room/messages/stream`,
      `/diagnostics/console/organizations/${ORG_ID}/ceo-room/messages`,
    ]);
    expect(result.messages[0]?.content).toBe('fallback reply');
  });
});
