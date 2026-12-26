import { cleanup, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/App';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type {
  ConsoleMediaUploadItemRequest,
  CreateDiscussionSessionRequest,
  DiscussionHarnessTemplate,
  DiscussionSessionResponse,
  SubmitDiscussionInterventionOptions,
} from '../../src/renderer/api/types';
import { DiscussionRoom, type DiscussionRoomClient } from '../../src/renderer/components/center/DiscussionRoom';
import { MarkdownContent } from '../../src/renderer/components/common/MarkdownContent';
import {
  appendDagImagePathsNote,
  detectImageMagicMediaType,
  validateAndReadAttachedImages,
} from '../../src/renderer/components/common/imageAttachments';
import { sanitizeMarkdownImageSrc } from '../../src/renderer/components/common/markdownParser';
import { TEST_PROJECT } from '../fixtures/consoleProject';

class NoopResizeObserver {
  public observe(): void {
    // noop for jsdom cmdk measurement
  }
  public unobserve(): void {
    // noop for jsdom cmdk measurement
  }
  public disconnect(): void {
    // noop for jsdom cmdk measurement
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

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x14, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
]);
const GIF_BYTES = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00]);
const SVG_BYTES = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

function makeImageFile(bytes: Uint8Array, name: string, type: string): File {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new File([copy.buffer], name, { type });
}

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
        description: '기본 토론',
        defaultMaxRounds: 2,
      },
    ],
    defaultMaxRounds: 2,
    system: {
      participantPreamble: '읽기 전용 근거 검증',
      untrustedTurnsGuard: '신뢰 경계',
      citationHarness: '인용 규약',
      injectedSteeringPrefix: '사용자 중재',
    },
    convergenceGate: {
      concludedTag: 'CONCLUDED',
      continueTag: 'CONTINUE_ROUND',
      gateInstructionTemplate: '현재 {{round}}/{{max_rounds}}',
      finalSynthesisInstruction: '최종 결론',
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
        instruction: '초안',
      },
      {
        stepIndex: 1,
        round: 1,
        role: 'b',
        opening: true,
        convergenceGate: false,
        shortLabel: 'B 초안',
        title: '참가자 B 초안',
        instruction: '초안',
      },
      {
        stepIndex: 2,
        round: 2,
        role: 'moderator',
        opening: false,
        convergenceGate: true,
        shortLabel: '최종 결론',
        title: '중재자 수렴 결론',
        instruction: '결론',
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

function makeSession(req: CreateDiscussionSessionRequest): DiscussionSessionResponse {
  return {
    sessionId: 'disc-mm-1',
    requestId: req.requestId ?? 'req-mm-1',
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
    imagePaths: req.imagePaths ?? [],
    enableWebSearch: req.enableWebSearch,
    roundCounter: 1,
    maxRounds: req.maxRounds ?? 2,
    steps: makeHarness().initialSteps.map((s) => ({
      ...s,
      isSteering: false,
      status: 'pending',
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
    startedAtMs: 1_796_000_000_000,
    stepStartedAtMs: 1_796_000_000_000,
    createdAtMs: 1_796_000_000_000,
    updatedAtMs: 1_796_000_000_000,
  };
}

function dispatchClipboardPaste(target: Element, files: readonly File[]): Event {
  const pasteEvent = createEvent.paste(target);
  const items = files.map((file) => ({
    kind: 'file',
    type: file.type,
    getAsFile: (): File => file,
  }));
  Object.defineProperty(pasteEvent, 'clipboardData', {
    value: {
      items,
      files,
      types: files.length > 0 ? ['Files'] : ['text/plain'],
    },
  });
  fireEvent(target, pasteEvent);
  return pasteEvent;
}

describe('Round 18 Multimodal Image Support (Magic-Byte Validation, Paste, Upload, Chat/Discussion Forwarding, Markdown Lightbox)', () => {
  it('enforces PNG/JPEG/WebP/GIF magic bytes, rejects SVG and spoofed .png files, caps at 4 images, and sanitizes Markdown image URLs', async () => {
    expect(detectImageMagicMediaType(PNG_BYTES)).toBe('image/png');
    expect(detectImageMagicMediaType(JPEG_BYTES)).toBe('image/jpeg');
    expect(detectImageMagicMediaType(WEBP_BYTES)).toBe('image/webp');
    expect(detectImageMagicMediaType(GIF_BYTES)).toBe('image/gif');
    expect(detectImageMagicMediaType(SVG_BYTES)).toBeNull();

    // Reject explicit SVG and spoofed SVG-as-PNG
    const svgFile = makeImageFile(SVG_BYTES, 'diagram.svg', 'image/svg+xml');
    const spoofedPng = makeImageFile(SVG_BYTES, 'spoof.png', 'image/png');
    const badRes = await validateAndReadAttachedImages([svgFile, spoofedPng], []);
    expect(badRes.items).toHaveLength(0);
    expect(badRes.error).toContain('SVG');

    const spoofOnly = await validateAndReadAttachedImages([spoofedPng], []);
    expect(spoofOnly.items).toHaveLength(0);
    expect(spoofOnly.error).toContain('유효한 PNG, JPEG, WebP, GIF');

    // Accept up to 4 valid raster images and reject the 5th
    const fiveValid = [
      makeImageFile(PNG_BYTES, '', 'image/png'),
      makeImageFile(JPEG_BYTES, 'photo.jpg', 'image/jpeg'),
      makeImageFile(WEBP_BYTES, 'card.webp', 'image/webp'),
      makeImageFile(GIF_BYTES, 'anim.gif', 'image/gif'),
      makeImageFile(PNG_BYTES, 'fifth.png', 'image/png'),
    ];
    const validRes = await validateAndReadAttachedImages(fiveValid, []);
    expect(validRes.items).toHaveLength(4);
    expect(validRes.items[0]?.name).toBe('screenshot-1.png');
    expect(validRes.error).toContain('최대 4장');

    // Markdown image URL allowlist vs blocked schemes
    expect(sanitizeMarkdownImageSrc('http://127.0.0.1:7979/diagnostics/console/media/abc')).toBe(
      'http://127.0.0.1:7979/diagnostics/console/media/abc',
    );
    expect(sanitizeMarkdownImageSrc('data:image/png;base64,iVBORw0KGgo=')).toBe(
      'data:image/png;base64,iVBORw0KGgo=',
    );
    expect(sanitizeMarkdownImageSrc('javascript:alert(1)')).toBeNull();
    expect(sanitizeMarkdownImageSrc('file:///etc/passwd')).toBeNull();
    expect(sanitizeMarkdownImageSrc('data:image/svg+xml;base64,PHN2Zz4=')).toBeNull();

    // DAG local path instruction helper
    const dagNote = appendDagImagePathsNote('미션 실행', [
      '/Users/tester/.heterarchy/runtime/media/a1b2.png',
    ]);
    expect(dagNote).toContain('[첨부 이미지 로컬 경로 — 비전/read_file 도구로 직접 확인하세요]');
    expect(dagNote).toContain('- /Users/tester/.heterarchy/runtime/media/a1b2.png');
  });

  it('pastes Cmd+V screenshots in FloatingComposer without breaking text paste, uploads via POST /diagnostics/console/media, forwards image_paths in 일반 대화, and opens lightbox', async () => {
    const user = userEvent.setup();
    const capturedBodies: { readonly url: string; readonly body: unknown }[] = [];

    const requestUrl = (input: RequestInfo | URL): string =>
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

    const fetchImpl: typeof fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);
      const rawBody = typeof init?.body === 'string' ? init.body : '{}';
      const parsed: unknown = rawBody.length > 0 ? JSON.parse(rawBody) : {};
      capturedBodies.push({ url, body: parsed });

      if (url.endsWith('/diagnostics/console/media') && init?.method === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: [
                {
                  mediaId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
                  name: 'screenshot-1.png',
                  mediaType: 'image/png',
                  byteLength: PNG_BYTES.byteLength,
                  stagedPath:
                    '/Users/tester/.heterarchy/runtime/media/a1b2c3d4e5f60718293a4b5c6d7e8f90.png',
                  url: '/diagnostics/console/media/a1b2c3d4e5f60718293a4b5c6d7e8f90',
                },
              ],
            }),
            { status: 200 },
          ),
        );
      }

      if (url.endsWith('/diagnostics/console/chat') && init?.method === 'POST') {
        const threadId =
          typeof parsed === 'object' &&
          parsed !== null &&
          'thread_id' in parsed &&
          typeof parsed.thread_id === 'string'
            ? parsed.thread_id
            : 'thread-mm';
        return Promise.resolve(
          new Response(
            JSON.stringify({
              thread_id: threadId,
              turn_id: 'turn-mm-1',
              reply: '스크린샷에서 핵심 레이아웃을 확인했습니다.',
              model_id: 'claude-opus-5-5',
              provider: 'agy',
              effect: 'high',
              fast_mode: false,
              latency_ms: 25,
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
      }

      return Promise.resolve(new Response('{}', { status: 404 }));
    });

    const client = new GatewayClient({ baseUrl: 'http://127.0.0.1:7979', fetchImpl });
    render(<App client={client} initialCenterView="empty" skipInitialFetch={true} initialProject={TEST_PROJECT} />);

    const textarea = screen.getByLabelText('프롬프트 입력');

    // Plain text paste must NOT call preventDefault
    const plainPaste = dispatchClipboardPaste(textarea, []);
    expect(plainPaste.defaultPrevented).toBe(false);

    // Image screenshot Cmd+V paste DOES call preventDefault and creates thumbnail chip
    const screenshot = makeImageFile(PNG_BYTES, '', 'image/png');
    const imagePaste = dispatchClipboardPaste(textarea, [screenshot]);
    expect(imagePaste.defaultPrevented).toBe(true);

    const chip = await screen.findByTestId('composer-attached-image-chip');
    expect(chip.textContent).toContain('screenshot-1.png');

    // Clicking the thumbnail opens the lightbox and Escape closes it
    await user.click(within(chip).getByRole('button', { name: 'screenshot-1.png 확대 보기' }));
    expect(screen.getByTestId('image-lightbox-modal')).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('image-lightbox-modal')).toBeNull();

    // Submit with empty textarea -> uploads media, embeds ![screenshot-1.png](http://127.0.0.1:7979/...), forwards image_paths
    const sendButton = screen.getByRole<HTMLButtonElement>('button', { name: '보내기' });
    expect(sendButton.disabled).toBe(false);
    await user.click(sendButton);

    const userBubble = await screen.findByTestId('chat-bubble-user');
    const renderedImg = within(userBubble).getByTestId<HTMLImageElement>('markdown-image');
    expect(renderedImg.src).toBe(
      'http://127.0.0.1:7979/diagnostics/console/media/a1b2c3d4e5f60718293a4b5c6d7e8f90',
    );
    expect(userBubble.textContent).toContain('첨부한 이미지를 검토·설명해 주세요.');

    const chatCall = capturedBodies.find((entry) => entry.url.endsWith('/diagnostics/console/chat'));
    expect(chatCall).toBeDefined();
    const chatBody = chatCall?.body;
    expect(chatBody).toMatchObject({
      image_paths: [
        '/Users/tester/.heterarchy/runtime/media/a1b2c3d4e5f60718293a4b5c6d7e8f90.png',
      ],
    });

    // Clicking the rendered image inside the chat bubble opens the lightbox
    await user.click(renderedImg);
    expect(screen.getByTestId('image-lightbox-modal')).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('image-lightbox-modal')).toBeNull();
  });

  it('supports image paste/attach, uploadConsoleMedia, and imagePaths forwarding in DiscussionRoom starter and mid-run intervention', async () => {
    const user = userEvent.setup();
    const createdRequests: CreateDiscussionSessionRequest[] = [];
    const interventionCalls: {
      readonly text: string;
      readonly options: SubmitDiscussionInterventionOptions | undefined;
    }[] = [];
    let uploadCounter = 0;

    const uploadConsoleMedia = vi.fn(
      (images: readonly ConsoleMediaUploadItemRequest[]) => {
        uploadCounter += 1;
        const suffix = String(uploadCounter).padStart(32, 'a');
        const first = images[0];
        return Promise.resolve({
          items: [
            {
              mediaId: suffix,
              name: first?.name ?? 'screenshot-1.png',
              mediaType: first?.mediaType ?? 'image/png',
              byteLength: 16,
              stagedPath: `/Users/tester/.heterarchy/runtime/media/${suffix}.png`,
              url: `http://127.0.0.1:7979/diagnostics/console/media/${suffix}`,
            },
          ],
        });
      },
    );

    const mockClient: DiscussionRoomClient = {
      fetchHarness: vi.fn(() => Promise.resolve(makeHarness())),
      createSession: vi.fn((req: CreateDiscussionSessionRequest) => {
        createdRequests.push(req);
        return Promise.resolve(makeSession(req));
      }),
      streamSession: vi.fn(() => new Promise<void>(() => undefined)),
      submitIntervention: vi.fn(
        (
          _sessionId: string,
          text: string,
          _signal?: AbortSignal,
          _requestId?: string,
          options?: SubmitDiscussionInterventionOptions,
        ) => {
          interventionCalls.push({ text, options });
          const req = createdRequests[0];
          if (req === undefined) {
            throw new Error('Expected session to exist');
          }
          return Promise.resolve({
            ...makeSession(req),
            pendingInterventionsCount: 1,
          });
        },
      ),
      stopSession: vi.fn((): Promise<DiscussionSessionResponse> => {
        const req = createdRequests[0];
        if (req === undefined) {
          throw new Error('Expected session to exist');
        }
        return Promise.resolve({ ...makeSession(req), status: 'partial', stoppedByUser: true });
      }),
      getSession: vi.fn(() => Promise.reject(new Error('unused'))),
      uploadConsoleMedia,
    };

    render(<DiscussionRoom active={true} discussionClient={mockClient} />);

    // Wait for starter textarea and paste a PNG screenshot
    const goalTextarea = await screen.findByLabelText('공통 목표');
    await user.type(goalTextarea, '이 아키텍처 다이어그램을 검토해 주세요');
    dispatchClipboardPaste(goalTextarea, [makeImageFile(PNG_BYTES, 'arch.png', 'image/png')]);

    const starterChip = await screen.findByTestId('composer-attached-image-chip');
    expect(starterChip.textContent).toContain('arch.png');

    await user.click(screen.getByRole('button', { name: '토론 시작' }));

    await waitFor(() => {
      expect(createdRequests).toHaveLength(1);
    });
    expect(uploadConsoleMedia).toHaveBeenCalledTimes(1);
    const firstCreate = createdRequests[0];
    expect(firstCreate?.goal).toContain(
      `![arch.png](http://127.0.0.1:7979/diagnostics/console/media/${'1'.padStart(32, 'a')})`,
    );
    expect(firstCreate?.imagePaths).toEqual([
      `/Users/tester/.heterarchy/runtime/media/${'1'.padStart(32, 'a')}.png`,
    ]);

    // Attach a JPEG image in docked mid-run intervention box and submit
    const interventionInput = await screen.findByLabelText('직접 중재 입력');
    dispatchClipboardPaste(interventionInput, [makeImageFile(JPEG_BYTES, 'trace.jpg', 'image/jpeg')]);
    await waitFor(() => {
      expect(screen.getByTestId('composer-attached-image-chip').textContent).toContain('trace.jpg');
    });

    await user.click(screen.getByRole('button', { name: '중재자에게 전달' }));

    await waitFor(() => {
      expect(interventionCalls).toHaveLength(1);
    });
    expect(uploadConsoleMedia).toHaveBeenCalledTimes(2);
    expect(interventionCalls[0]?.text).toContain(
      `![trace.jpg](http://127.0.0.1:7979/diagnostics/console/media/${'2'.padStart(32, 'a')})`,
    );
    expect(interventionCalls[0]?.options?.imagePaths).toEqual([
      `/Users/tester/.heterarchy/runtime/media/${'2'.padStart(32, 'a')}.png`,
    ]);
  });

  it('renders allowed Markdown images with lightbox zoom and blocks javascript:, file://, and SVG data URLs', async () => {
    const user = userEvent.setup();
    render(
      <MarkdownContent
        text={[
          '![safe-shot](http://127.0.0.1:7979/diagnostics/console/media/00001111222233334444555566667777)',
          '![xss](javascript:alert(1))',
          '![local](file:///etc/passwd)',
          '![vector](data:image/svg+xml;base64,PHN2Zz4=)',
        ].join('\n\n')}
      />,
    );

    const images = screen.getAllByTestId<HTMLImageElement>('markdown-image');
    expect(images).toHaveLength(1);
    expect(images[0]?.src).toBe(
      'http://127.0.0.1:7979/diagnostics/console/media/00001111222233334444555566667777',
    );
    expect(screen.getAllByTestId('markdown-image-blocked')).toHaveLength(3);

    const safeImg = images[0];
    expect(safeImg).toBeDefined();
    if (safeImg !== undefined) {
      await user.click(safeImg);
    }
    const modal = screen.getByTestId('image-lightbox-modal');
    expect(modal).toBeTruthy();
    await user.click(modal);
    expect(screen.queryByTestId('image-lightbox-modal')).toBeNull();
  });
});
