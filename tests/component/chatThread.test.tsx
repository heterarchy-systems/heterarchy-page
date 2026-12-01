import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/App';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { ActiveThreadStream } from '../../src/renderer/components/center/ActiveThreadStream';
import type { ActiveThreadView } from '../../src/renderer/components/types/uiModels';
import {
  expectBoolean,
  expectRecord,
  expectString,
  requireField,
} from '../../src/shared/decode';

interface CapturedChatCall {
  readonly url: string;
  readonly body: string;
}

function makeChatTransport(
  status: 'completed' | 'unavailable' | 'legacy' = 'completed',
  errorCode: 'cli_not_found' | 'cli_auth_required' = 'cli_not_found',
): {
  readonly fetchImpl: typeof fetch;
  readonly calls: CapturedChatCall[];
} {
  const calls: CapturedChatCall[] = [];
  let turn = 0;
  const fetchImpl: typeof fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.endsWith('/diagnostics/console/chat') && init?.method === 'POST') {
      const rawBody: unknown = JSON.parse(typeof init.body === 'string' ? init.body : '{}');
      const body = expectRecord(rawBody, 'test.consoleChat.request');
      calls.push({ url, body: typeof init.body === 'string' ? init.body : '' });
      turn += 1;
      return Promise.resolve(
        new Response(
          JSON.stringify({
            thread_id: expectString(
              requireField(body, 'thread_id', 'test.consoleChat.request'),
              'test.consoleChat.request.thread_id',
            ),
            turn_id: 'cli-turn-' + String(turn),
            reply:
              status === 'completed'
                ? 'Actual CLI response ' + String(turn)
                : status === 'legacy'
                  ? 'Legacy Gateway reply without an execution receipt.'
                  : errorCode === 'cli_auth_required'
                    ? 'CLI login required. Sign in at Settings -> CLI 연결.'
                    : 'CLI not found. Register executable path in Settings -> CLI 연결.',
            model_id: expectString(
              requireField(body, 'model_id', 'test.consoleChat.request'),
              'test.consoleChat.request.model_id',
            ),
            provider: expectString(
              requireField(body, 'provider', 'test.consoleChat.request'),
              'test.consoleChat.request.provider',
            ),
            effect: expectString(
              requireField(body, 'effect', 'test.consoleChat.request'),
              'test.consoleChat.request.effect',
            ),
            fast_mode: expectBoolean(
              requireField(body, 'fast_mode', 'test.consoleChat.request'),
              'test.consoleChat.request.fast_mode',
            ),
            latency_ms: 12,
            created_at_ms: 1_700_000_000_000 + turn,
            ...(status === 'legacy'
              ? {}
              : {
                  execution_status: status,
                  reasoning_summary:
                    status === 'completed' ? 'CLI reasoning summary ' + String(turn) : null,
                  events:
                    status === 'completed'
                      ? [
                          {
                            sequence: 1,
                            event_type: 'RESPONSE',
                            item_type: 'agent_response',
                            status: 'completed',
                          },
                        ]
                      : [],
                  error_code: status === 'completed' ? null : errorCode,
                }),
            messages: [],
          }),
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(new Response('{}', { status: 404 }));
  };
  return { fetchImpl, calls };
}

afterEach(() => {
  cleanup();
});

const IDLE_STREAM = {
  streamKey: 'thread-chat',
  snapshotId: null,
  text: '',
  offset: 0,
  isCompleted: false,
  isStreaming: false,
  statusLabel: 'IDLE',
  errorMessage: null,
} as const;

function chatThread(overrides: Partial<ActiveThreadView>): ActiveThreadView {
  return {
    threadId: 'thread-chat',
    title: '안녕',
    promptText: '안녕',
    attachedSkillIds: [],
    assistantIntro: '',
    microActions: [],
    stream: IDLE_STREAM,
    inlineProgress: null,
    ...overrides,
  };
}

const noop = (): void => undefined;

describe('ActiveThreadStream conversational chat', () => {
  it('renders user and assistant bubbles with metadata and hides the empty stream catch-up', () => {
    render(
      <ActiveThreadStream
        thread={chatThread({
          messages: [
            { id: 'u1', role: 'user', content: '안녕' },
            {
              id: 'a1',
              role: 'assistant',
              content: '안녕하세요!',
              modelLabel: 'Claude Sonnet 5.5',
              effectLabel: 'high',
              fastMode: true,
              latencyMs: 812,
            },
          ],
        })}
        onOpenFileDiff={noop}
        onOpenDagTab={noop}
        onOpenSwarmTab={noop}
      />,
    );
    expect(screen.getByTestId('chat-bubble-user').textContent).toContain('안녕');
    expect(screen.getByTestId('chat-bubble-assistant').textContent).toContain('안녕하세요!');
    expect(screen.getByText('Claude Sonnet 5.5 · high · Fast Mode · 812ms')).not.toBeNull();
    expect(screen.queryByText(/No execution output recorded yet/i)).toBeNull();
    expect(screen.queryByTestId('chat-thinking')).toBeNull();
  });

  it('shows the thinking indicator while awaiting the assistant reply', () => {
    render(
      <ActiveThreadStream
        thread={chatThread({
          messages: [{ id: 'u1', role: 'user', content: '안녕' }],
          awaitingReply: true,
        })}
        onOpenFileDiff={noop}
        onOpenDagTab={noop}
        onOpenSwarmTab={noop}
      />,
    );
    expect(screen.getByTestId('chat-thinking').textContent).toContain('답변 생성 중...');
  });

  it('keeps the stream catch-up renderer for threads without chat messages', () => {
    render(
      <ActiveThreadStream
        thread={chatThread({})}
        onOpenFileDiff={noop}
        onOpenDagTab={noop}
        onOpenSwarmTab={noop}
      />,
    );
    expect(
      screen.getByText(/기록된 실행 출력이 없습니다|No execution output recorded yet/i),
    ).not.toBeNull();
  });

  it('keeps the stream renderer when a chat thread has streamed output', () => {
    render(
      <ActiveThreadStream
        thread={chatThread({
          messages: [{ id: 'u1', role: 'user', content: '안녕' }],
          stream: { ...IDLE_STREAM, text: 'live tail', offset: 9, isStreaming: true },
        })}
        onOpenFileDiff={noop}
        onOpenDagTab={noop}
        onOpenSwarmTab={noop}
      />,
    );
    expect(screen.getByText(/live tail/)).not.toBeNull();
  });
});

describe('App normal chat multi-turn', () => {
  it('keeps one thread across turns and renders each real assistant reply', async () => {
    const user = userEvent.setup();
    let turn = 0;
    const bodies: string[] = [];
    const chatFetch: typeof fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/diagnostics/console/chat') && init?.method === 'POST') {
        turn += 1;
        const requestBody = typeof init.body === 'string' ? init.body : '';
        bodies.push(requestBody);
        const decodedBody = expectRecord(JSON.parse(requestBody), 'test.consoleChat.request');
        return Promise.resolve(
          new Response(
            JSON.stringify({
              thread_id: expectString(
                requireField(decodedBody, 'thread_id', 'test.consoleChat.request'),
                'test.consoleChat.request.thread_id',
              ),
              turn_id: `turn-${String(turn)}`,
              reply: `reply-${String(turn)}`,
              model_id: 'claude-sonnet-5-5',
              provider: 'agy',
              effect: 'high',
              fast_mode: false,
              latency_ms: 100 + turn,
              created_at_ms: 1_763_000_000_000 + turn,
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
    const client = new GatewayClient({ baseUrl: 'https://gateway.example.com', fetchImpl: chatFetch });
    render(<App client={client} initialCenterView="empty" skipInitialFetch={true} />);

    const composer = screen.getByLabelText('Prompt composer');
    await user.type(composer, '안녕');
    await user.click(screen.getByRole('button', { name: 'Send prompt' }));
    expect(await screen.findByText('reply-1')).not.toBeNull();

    await user.type(screen.getByLabelText('Prompt composer'), '두번째 질문');
    await user.click(screen.getByRole('button', { name: 'Send prompt' }));
    expect(await screen.findByText('reply-2')).not.toBeNull();

    const conversation = screen.getByTestId('chat-conversation');
    expect(within(conversation).getAllByTestId('chat-bubble-user')).toHaveLength(2);
    expect(within(conversation).getAllByTestId('chat-bubble-assistant')).toHaveLength(2);
    expect(bodies).toHaveLength(2);
    const firstBody: unknown = JSON.parse(bodies[0] ?? '{}');
    const secondBody: unknown = JSON.parse(bodies[1] ?? '{}');
    expect(firstBody).toMatchObject({ message: '안녕', fast_mode: false });
    expect(secondBody).toMatchObject({ message: '두번째 질문' });
    if (typeof firstBody === 'object' && firstBody !== null && typeof secondBody === 'object' && secondBody !== null) {
      expect('thread_id' in firstBody && 'thread_id' in secondBody && firstBody.thread_id === secondBody.thread_id).toBe(true);
    }
  });

  it.each(['DAG', 'Swarm'])('shows an unregistered workspace for %s without sending console chat', async (mode) => {
    const user = userEvent.setup();
    const transport = makeChatTransport();
    const client = new GatewayClient({ baseUrl: 'https://gateway.example.com', fetchImpl: transport.fetchImpl });
    render(<App client={client} initialCenterView="empty" skipInitialFetch={true} />);
    await user.click(screen.getByRole('button', { name: mode + ' 모드' }));
    await user.click(screen.getByTestId('agent-count-option-3'));
    await user.type(screen.getByLabelText('Prompt composer'), '실행할 목표');
    await user.click(screen.getByRole('button', { name: 'Send prompt' }));
    expect(await screen.findByText('Gateway에 등록된 워크스페이스를 선택하세요.')).not.toBeNull();
    expect(screen.getByTestId('chat-user-mode-badge').textContent).toContain('OFFLINE / NOT DISPATCHED');
    expect(screen.queryByTestId('chat-orchestration-card')).toBeNull();
    expect(transport.calls).toHaveLength(0);
  });

  it('deletes a conversation thread from the sidebar and dispatches DELETE to Gateway', async () => {
    const user = userEvent.setup();
    const deletedUrls: string[] = [];
    const transport = makeChatTransport();
    const fetchWithDelete: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (init?.method === 'DELETE' && url.includes('/diagnostics/console/chat/')) {
        deletedUrls.push(url);
        const threadId = url.split('/').at(-1) ?? 'thread-1';
        return Promise.resolve(
          new Response(
            JSON.stringify({ thread_id: threadId, deleted_messages: 2 }),
            { status: 200 },
          ),
        );
      }
      return transport.fetchImpl(input, init);
    };
    const client = new GatewayClient({ baseUrl: 'https://gateway.example.com', fetchImpl: fetchWithDelete });
    render(<App client={client} initialCenterView="empty" skipInitialFetch={true} />);

    await user.type(screen.getByLabelText('Prompt composer'), '삭제 테스트 대화');
    await user.click(screen.getByRole('button', { name: 'Send prompt' }));
    expect(await screen.findByText('Actual CLI response 1')).not.toBeNull();

    const sidebar = screen.getByLabelText('Projects and recent threads');
    expect(within(sidebar).getByText('삭제 테스트 대화')).not.toBeNull();

    const deleteBtn = within(sidebar).getByRole('button', { name: '대화방 삭제' });
    await user.click(deleteBtn);

    expect(within(sidebar).queryByText('삭제 테스트 대화')).toBeNull();
    expect(screen.getByText('What should we build?')).not.toBeNull();
    expect(deletedUrls).toHaveLength(1);
    expect(deletedUrls[0]).toContain('/diagnostics/console/chat/thread-');
  });

  it('renames and favorites a conversation thread in ProjectSidebar and persists to Gateway item-metadata', async () => {
    const user = userEvent.setup();
    const metadataPayloads: string[] = [];
    const transport = makeChatTransport();
    const fetchWithMeta: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (init?.method === 'POST' && url.endsWith('/diagnostics/console/item-metadata')) {
        metadataPayloads.push(typeof init.body === 'string' ? init.body : '');
        return Promise.resolve(
          new Response(JSON.stringify({ items: [] }), { status: 200 }),
        );
      }
      return transport.fetchImpl(input, init);
    };
    const client = new GatewayClient({ baseUrl: 'https://gateway.example.com', fetchImpl: fetchWithMeta });
    render(<App client={client} initialCenterView="empty" skipInitialFetch={true} />);

    await user.type(screen.getByLabelText('Prompt composer'), '초기 대화 제목');
    await user.click(screen.getByRole('button', { name: 'Send prompt' }));
    expect(await screen.findByText('Actual CLI response 1')).not.toBeNull();

    const sidebar = screen.getByLabelText('Projects and recent threads');
    const favBtn = within(sidebar).getByRole('button', { name: '대화방 즐겨찾기' });
    expect(favBtn.getAttribute('aria-pressed')).toBe('false');
    await user.click(favBtn);
    expect(within(sidebar).getByRole('button', { name: '대화방 즐겨찾기' }).getAttribute('aria-pressed')).toBe('true');

    const renameBtn = within(sidebar).getByRole('button', { name: '대화방 이름 수정' });
    await user.click(renameBtn);
    const renameInput = within(sidebar).getByLabelText('대화방 새 이름 입력');
    await user.clear(renameInput);
    await user.type(renameInput, '수정된 대화방 이름{Enter}');

    expect(within(sidebar).getByText('수정된 대화방 이름')).not.toBeNull();
    expect(metadataPayloads.length).toBeGreaterThanOrEqual(2);
    expect(metadataPayloads.some((p) => p.includes('"is_favorite":true'))).toBe(true);
    expect(metadataPayloads.some((p) => p.includes('"custom_title":"수정된 대화방 이름"'))).toBe(true);
  });
});
