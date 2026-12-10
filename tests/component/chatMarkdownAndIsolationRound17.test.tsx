import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { parseNodeId, parseSnapshotId, parseWorkspaceId } from '../../src/shared/ids';
import App from '../../src/renderer/App';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { ActiveThreadStream } from '../../src/renderer/components/center/ActiveThreadStream';
import {
  canReuseActiveDraftTurn,
  resolveActiveDraftThreadView,
} from '../../src/renderer/components/center/chatThreadIsolation';
import { FloatingComposer } from '../../src/renderer/components/center/FloatingComposer';
import { StreamCatchupRenderer } from '../../src/renderer/components/center/StreamCatchupRenderer';
import { StreamBufferStore } from '../../src/renderer/stores/streamBufferStore';
import type { ActiveThreadView, DagStateView } from '../../src/renderer/components/types/uiModels';
import { TEST_PROJECT } from '../fixtures/consoleProject';

class NoopResizeObserver {
  public observe(): void {
    // jsdom stub for cmdk popover measurement
  }
  public unobserve(): void {
    // jsdom stub for cmdk popover measurement
  }
  public disconnect(): void {
    // jsdom stub for cmdk popover measurement
  }
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', NoopResizeObserver);
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    value: (): void => undefined,
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  cleanup();
});

const noop = (): void => undefined;

const IDLE_STREAM = {
  streamKey: 'thread-round17',
  snapshotId: null,
  text: '',
  offset: 0,
  isCompleted: false,
  isStreaming: false,
  statusLabel: 'IDLE',
  errorMessage: null,
} as const;

function makeChatThread(overrides: Partial<ActiveThreadView>): ActiveThreadView {
  return {
    threadId: 'thread-round17',
    title: '마크다운 검토',
    promptText: '이거 검토좀 해줘',
    attachedSkillIds: [],
    assistantIntro: '',
    microActions: [],
    stream: IDLE_STREAM,
    inlineProgress: null,
    ...overrides,
  };
}

describe('Round 17 Markdown rendering, .md composer attachments, and hermetic 일반 대화 isolation', () => {
  it('isolates a brand-new 일반 대화 thread from stale workspace DAG state and EXITED stream buffers', async () => {
    const user = userEvent.setup();
    const staleNodeId = parseNodeId('11111111-1111-4111-8111-111111111111');
    const staleSnapshotId = parseSnapshotId('22222222-2222-4222-8222-222222222222');
    const staleWorkspaceId = parseWorkspaceId('44444444-4444-4444-8444-444444444444');

    const stalePrefix =
      '[INIT:codex] session=01a226fd-old-run\n[RESPONSE:codex] Stale completed DAG output from earlier run\n';
    const staleText = stalePrefix + 'x'.repeat(Math.max(0, 5157 - stalePrefix.length));

    const streamStore = new StreamBufferStore();
    streamStore.seedCompletedBuffer({
      snapshotId: staleSnapshotId,
      workspaceId: staleWorkspaceId,
      nodeId: staleNodeId,
      text: staleText,
      status: 'EXITED',
      exitCode: 0,
    });

    const staleDagState: DagStateView = {
      kind: 'found',
      goalId: '33333333-3333-4333-8333-333333333333',
      dagRevision: 1,
      headRevision: 1,
      nodes: [
        {
          nodeId: staleNodeId,
          ordinal: 1,
          title: 'Old Worker Node',
          objective: 'Run prior task',
          acceptance: [],
          lifecycle: 'completed',
          lifecycleReason: null,
          status: 'completed',
          waitingOn: [],
          revision: 1,
          evidenceCount: 1,
          snapshotId: staleSnapshotId,
        },
      ],
      edges: [],
      lineage: [],
    };

    const resolveChatRef: { current: ((res: Response) => void) | undefined } = {
      current: undefined,
    };
    const requestUrl = (input: RequestInfo | URL): string =>
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const fetchImpl: typeof fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);
      if (url.endsWith('/diagnostics/console/chat') && init?.method === 'POST') {
        return new Promise<Response>((resolve) => {
          resolveChatRef.current = resolve;
        });
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });

    const client = new GatewayClient({ baseUrl: 'https://gw.test', fetchImpl });
    render(
      <App
        client={client}
        streamStore={streamStore}
        initialDagState={staleDagState}
        initialCenterView="empty"
        skipInitialFetch={true} initialProject={TEST_PROJECT}
      />,
    );

    const composer = screen.getByLabelText('프롬프트 입력');
    await user.type(composer, '이거 검토좀 해줘');
    await user.click(screen.getByRole('button', { name: '보내기' }));

    // While awaiting reply, thinking indicator is visible and ZERO stale DAG/EXITED buffer bleeds in!
    const thinking = await screen.findByTestId('chat-thinking');
    expect(thinking.textContent).toContain('답변 생성 중...');
    expect(screen.queryByTestId('stream-catchup-renderer')).toBeNull();
    expect(screen.queryByText(/EXITED · completed/)).toBeNull();
    expect(screen.queryByText(/offset 5157/)).toBeNull();
    expect(screen.queryByText(/01a226fd-old-run/)).toBeNull();
    expect(screen.queryByText(/Goal DAG/)).toBeNull();

    // Resolve assistant reply with Markdown content and verify clean isolation persists.
    const sentCalls = vi.mocked(fetchImpl).mock.calls;
    const chatPostCall = sentCalls.find(([u]) => requestUrl(u).endsWith('/diagnostics/console/chat'));
    const sentRaw = typeof chatPostCall?.[1]?.body === 'string' ? chatPostCall[1].body : '{}';
    const sentObj: unknown = JSON.parse(sentRaw);
    const actualThreadId =
      typeof sentObj === 'object' &&
      sentObj !== null &&
      'thread_id' in sentObj &&
      typeof sentObj.thread_id === 'string'
        ? sentObj.thread_id
        : 'thread-unknown';

    resolveChatRef.current?.(
      new Response(
        JSON.stringify({
          thread_id: actualThreadId,
          turn_id: 'turn-md-1',
          reply: '## 검토 요약\n\n- `codegraph-operator` 계약이 명확합니다.\n',
          model_id: 'claude-opus-5-5',
          provider: 'agy',
          effect: 'high',
          fast_mode: false,
          latency_ms: 42,
          created_at_ms: 1_796_000_000_000,
          execution_status: 'completed',
          reasoning_summary: null,
          events: [],
          error_code: null,
          messages: [],
        }),
        { status: 200 },
      ),
    );

    const assistantBubble = await screen.findByTestId('chat-bubble-assistant');
    expect(within(assistantBubble).getByRole('heading', { name: '검토 요약' })).toBeTruthy();
    const inlineCode = assistantBubble.querySelector('code');
    expect(inlineCode?.textContent).toBe('codegraph-operator');
    expect(assistantBubble.textContent).not.toContain('`codegraph-operator`');
    expect(screen.queryByTestId('stream-catchup-renderer')).toBeNull();
    expect(screen.queryByText(/Goal DAG/)).toBeNull();

    // Direct hermetic invariant check: even if a caller passes a completed EXITED/5157 buffer
    // and selectedDagNode alongside a pure 일반 대화 draft, resolveActiveDraftThreadView emits
    // an IDLE stream and strictly scopes liveChatStatus to matching threadId only.
    const staleEntry = streamStore.getBuffer(staleSnapshotId);
    const staleNode = staleDagState.nodes[0] ?? null;
    const isolatedView = resolveActiveDraftThreadView({
      draft: {
        threadId: 'chat-thread-fresh',
        workspaceId: staleWorkspaceId,
        title: '새 일반 대화',
        promptText: '안녕',
        attachedSkillIds: [],
        assistantIntro: '',
        microActions: [],
        messages: [{ id: 'm1', role: 'user', content: '안녕' }],
        awaitingReply: true,
      },
      streamEntries: streamStore.getSnapshot().entries,
      activeBufferEntry: staleEntry,
      selectedDagNode: staleNode,
      dagState: staleDagState,
      dagRun: null,
      liveChatStatus: {
        threadId: 'other-thread-id',
        view: { actionLabel: '도구 실행 중', detail: 'wrong thread', textPreview: 'leak' },
      },
      mapBufferToDisplay: () => {
        throw new Error('must not bind stale execution buffer to pure 일반 대화 thread');
      },
    });
    expect(isolatedView.stream.statusLabel).toBe('IDLE');
    expect(isolatedView.stream.offset).toBe(0);
    expect(isolatedView.stream.text).toBe('');
    expect(isolatedView.inlineProgress).toBeNull();
    expect(isolatedView.liveChatStatus).toBeNull();

    // Round 35: in-thread chat follow-ups reuse an active DAG draft thread
    // unless forceNewThread is explicitly requested; native runs still never reuse pure chat drafts.
    const dagDraft: Parameters<typeof canReuseActiveDraftTurn>[0]['activeDraftTurn'] = {
      threadId: 'dag-thread-1',
      workspaceId: staleWorkspaceId,
      title: 'Old DAG',
      promptText: 'run dag',
      attachedSkillIds: [],
      assistantIntro: '',
      microActions: [],
      executionMode: 'dag',
      goalId: staleDagState.goalId,
      messages: [{ id: 'd1', role: 'user', content: 'run dag' }],
    };
    expect(
      canReuseActiveDraftTurn({
        submissionKind: 'chat',
        forceNewThread: false,
        centerView: 'thread',
        activeDraftTurn: dagDraft,
      })?.threadId,
    ).toBe('dag-thread-1');
    expect(
      canReuseActiveDraftTurn({
        submissionKind: 'chat',
        forceNewThread: true,
        centerView: 'thread',
        activeDraftTurn: dagDraft,
      }),
    ).toBeNull();
  });

  it('renders GFM headings, inline code, code fences, lists, and tables in ChatBubble and StreamCatchupRenderer without raw backticks', () => {
    const markdownSample = [
      '## 아키텍처 검토',
      '',
      '핵심 모듈 `codegraph-operator` 상태:',
      '',
      '- 항목 1',
      '- 항목 2',
      '',
      '| 모듈 | 상태 |',
      '| --- | --- |',
      '| `runner` | PASS |',
      '',
      '```ts',
      'const ok = true;',
      '```',
    ].join('\n');

    render(
      <>
        <ActiveThreadStream
          thread={makeChatThread({
            messages: [
              {
                id: 'u-md',
                role: 'user',
                content: `이 문서 검토해줘\n\n### 첨부 문서: \`spec.md\`\n\n${markdownSample}`,
              },
              {
                id: 'a-md',
                role: 'assistant',
                content: markdownSample,
              },
            ],
          })}
          onOpenFileDiff={noop}
          onOpenDagTab={noop}
        />

        <StreamCatchupRenderer
          streamKey="stream-md"
          text={`[INIT:codex] session=abc\n[RESPONSE:codex] ${markdownSample}`}
          offset={200}
          isCompleted={true}
          isStreaming={false}
          statusLabel="EXITED · completed"
        />
      </>,
    );

    // User bubble splits embedded `.md` document into a collapsible card with rendered GFM Markdown
    const userBubble = screen.getByTestId('chat-bubble-user');
    const attachedCard = within(userBubble).getByTestId('chat-attached-document-card');
    expect(attachedCard.textContent).toContain('spec.md');
    expect(within(attachedCard).getByRole('table')).toBeTruthy();
    expect(attachedCard.querySelector('pre code')?.textContent).toContain('const ok = true;');

    // Assistant bubble renders full GFM Markdown without raw backticks
    const assistantBubble = screen.getByTestId('chat-bubble-assistant');
    expect(within(assistantBubble).getByRole('heading', { name: '아키텍처 검토' })).toBeTruthy();
    expect(within(assistantBubble).getByRole('table')).toBeTruthy();
    expect(assistantBubble.querySelectorAll('li')).toHaveLength(2);
    expect(assistantBubble.querySelector('pre code')?.textContent).toContain('const ok = true;');
    expect(assistantBubble.textContent).not.toContain('`codegraph-operator`');

    // StreamCatchupRenderer response entry also renders full GFM Markdown without raw backticks
    const streamRoot = screen.getByTestId('stream-catchup-renderer');
    expect(within(streamRoot).getByRole('heading', { name: '아키텍처 검토' })).toBeTruthy();
    expect(within(streamRoot).getByRole('table')).toBeTruthy();
    expect(streamRoot.querySelector('pre code')?.textContent).toContain('const ok = true;');
    expect(streamRoot.textContent).not.toContain('`codegraph-operator`');
  });

  it('attaches .md files via file picker and drag-and-drop in FloatingComposer, rejects unsupported binaries, submits structured Markdown, and clears chips', async () => {
    const user = userEvent.setup();
    const submittedPrompts: (string | undefined)[] = [];
    const onSubmitPrompt = vi.fn((overridePromptText?: string) => {
      submittedPrompts.push(overridePromptText);
      return Promise.resolve();
    });

    render(
      <FloatingComposer
        draftText=""
        activeWorkspaceName="herterarchy"
        branchName="main"
        worktreeIsolated={true}
        approvalMode="approve_for_me"
        equippedSkillIds={[]}
        skills={[]}
        profiles={[]}
        selectedProfileId={null}
        isSubmitting={false}
        mutationsLocked={false}
        onChangeDraftText={noop}
        onToggleWorktree={noop}
        onCycleApprovalMode={noop}
        onSelectProfile={noop}
        onAttachSkill={noop}
        onRemoveSkill={noop}
        onRunSlashAction={noop}
        onSubmitPrompt={onSubmitPrompt}
      />,
    );

    // Initially submit is disabled with empty draft and no attachments
    const sendButton = screen.getByRole<HTMLButtonElement>('button', { name: '보내기' });
    expect(sendButton.disabled).toBe(true);

    // `+` popover exposes the image + `.md` document attachment action
    await user.click(screen.getByRole('button', { name: '스킬과 액션 열기' }));
    expect(screen.getByText('이미지·마크다운·문서 첨부 (.png, .jpg, .md, .txt)')).toBeTruthy();
    await user.keyboard('{Escape}');

    // Attach a `.md` file through the hidden file input
    const mdContent = '# 설계안\n\n- 핵심 목표: `isolation`\n';
    const mdFile = new File([mdContent], 'review-spec.md', { type: 'text/markdown' });
    const fileInput = screen.getByTestId<HTMLInputElement>('composer-document-file-input');
    fireEvent.change(fileInput, { target: { files: [mdFile] } });

    const chip = await screen.findByTestId('composer-attached-file-chip');
    expect(chip.textContent).toContain('review-spec.md');
    expect(sendButton.disabled).toBe(false);

    // Unsupported binary extension (.bin) displays a clear inline error and is NOT added as a chip
    const badFile = new File(['bin-bytes'], 'archive.bin', { type: 'application/octet-stream' });
    const form = fileInput.closest('form');
    expect(form).not.toBeNull();
    if (form !== null) {
      fireEvent.drop(form, {
        dataTransfer: {
          types: ['Files'],
          files: [badFile],
        },
      });
    }
    const errBanner = await screen.findByTestId('composer-attachment-error');
    expect(errBanner.textContent).toContain('지원하지 않는 파일 형식입니다');
    expect(screen.getAllByTestId('composer-attached-file-chip')).toHaveLength(1);

    // Drag-and-drop a second `.md` file attaches cleanly
    const secondMd = new File(['## 추가 노트\n\n확인 부탁드립니다.'], 'notes.md', {
      type: 'text/markdown',
    });
    if (form !== null) {
      fireEvent.drop(form, {
        dataTransfer: {
          types: ['Files'],
          files: [secondMd],
        },
      });
    }
    await waitFor(() => {
      expect(screen.getAllByTestId('composer-attached-file-chip')).toHaveLength(2);
    });

    // Submit composes attached `.md` files into structured Markdown and clears chips
    await user.click(sendButton);
    await waitFor(() => {
      expect(onSubmitPrompt).toHaveBeenCalledTimes(1);
    });
    const composed = submittedPrompts[0] ?? '';
    expect(composed).toContain('첨부한 문서를 검토해 주세요.');
    expect(composed).toContain('### 첨부 문서: `review-spec.md`');
    expect(composed).toContain('# 설계안');
    expect(composed).toContain('### 첨부 문서: `notes.md`');
    expect(screen.queryByTestId('composer-attached-file-chip')).toBeNull();
  });
});
