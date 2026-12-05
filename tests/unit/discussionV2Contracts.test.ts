import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  decodeDesktopNotificationRequest,
  DESKTOP_IPC_CHANNELS,
  DESKTOP_NOTIFICATION_BODY_MAX_CHARS,
  DESKTOP_NOTIFICATION_TITLE_MAX_CHARS,
  handleDesktopNotificationIpc,
  type DesktopAppInfo,
  type HeterarchyDesktopBridge,
  type TerminalCapabilityStatus,
} from '../../src/shared/ipc';
import { WireDecodeError } from '../../src/shared/decode';
import {
  areDesktopNotificationsEnabled,
  DESKTOP_NOTIFICATIONS_ENABLED_KEY,
  setDesktopNotificationsEnabled,
  triggerDesktopNotification,
} from '../../src/renderer/api/desktopNotifications';
import {
  NotificationCenterStore,
  type NotificationPubSubTransport,
} from '../../src/renderer/stores/notificationCenterStore';
import {
  decodeCommitDiscussionAdrResponse,
  decodeDiscussionAdrDraftResponse,
  decodeDiscussionPersonaItem,
  decodeDiscussionPersonaListResponse,
  decodeDiscussionPlanHandoffResponse,
  decodeDiscussionSessionResponse,
  decodeDiscussionSourceSnippetResponse,
  decodeVerifyDiscussionCitationsResponse,
} from '../../src/renderer/api/decoders';
import {
  unwrapAdrDraftFields,
  unwrapPlanPromptText,
} from '../../src/renderer/components/center/synthesisMarkdownUtils';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type { DiscussionModelsSpec } from '../../src/renderer/api/types';

interface CapturedCall {
  readonly method: string;
  readonly url: string;
  readonly body: unknown;
}

function makeGatewayClient(
  handler: (call: CapturedCall) => { readonly status?: number; readonly json: unknown },
): { readonly client: GatewayClient; readonly calls: CapturedCall[] } {
  const calls: CapturedCall[] = [];
  const fetchImpl: typeof fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const rawBody = init?.body;
    const call: CapturedCall = {
      method: init?.method ?? 'GET',
      url,
      body: typeof rawBody === 'string' ? JSON.parse(rawBody) : undefined,
    };
    calls.push(call);
    const res = handler(call);
    return Promise.resolve(
      new Response(JSON.stringify(res.json), {
        status: res.status ?? 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  };
  return {
    client: new GatewayClient({ baseUrl: 'https://gw.test', fetchImpl }),
    calls,
  };
}

const SAMPLE_MODELS: DiscussionModelsSpec = {
  a: { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', provider: 'agy', modelId: 'gemini-4-carbon', effect: 'high' },
  moderator: { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', provider: 'codex', modelId: 'gpt-6.2-sol', effect: 'xhigh' },
  b: { id: 'gpt-6-astra', label: 'GPT-6 Astra', provider: 'codex', modelId: 'gpt-6-astra', effect: 'high' },
};

function makeLegacySessionWire(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sessionId: 'disc-v1-1',
    requestId: 'req-v1-1',
    title: '기존 토론 세션',
    goal: '아키텍처 점검',
    presetId: 'standard-debate',
    harnessVersion: '1.0.0',
    status: 'completed',
    workspaceId: 'ws-1',
    workspaceName: 'heterarchy-page',
    workspacePath: '/Users/dev/heterarchy-page',
    models: SAMPLE_MODELS,
    attachedSkills: [],
    enableWebSearch: true,
    roundCounter: 2,
    maxRounds: 4,
    steps: [
      {
        stepIndex: 0,
        round: 1,
        role: 'a',
        opening: true,
        convergenceGate: false,
        isSteering: false,
        shortLabel: 'A 초안',
        title: '참가자 A 초안',
        instruction: '초안 작성',
        status: 'completed',
      },
    ],
    activeStep: null,
    turns: [
      {
        turnSeq: 1,
        role: 'a',
        model: 'gemini-4-carbon',
        text: '초안 내용',
        reasoningSummary: null,
        jobId: 'job-1',
        roundIndex: 1,
        stepLabel: 'A 초안',
        isSteering: false,
        events: [],
        createdAtMs: 1_795_000_000_000,
      },
    ],
    liveEvents: [],
    unavailableMessage: null,
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 2,
    startedAtMs: 1_795_000_000_000,
    stepStartedAtMs: null,
    createdAtMs: 1_795_000_000_000,
    updatedAtMs: 1_795_000_000_500,
    ...overrides,
  };
}

function installDesktopBridgeStub(
  sendNotification: HeterarchyDesktopBridge['sendNotification'],
): void {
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
    reason: 'Status-only',
  };
  const bridge: HeterarchyDesktopBridge = {
    pickDirectory: () => Promise.resolve(null),
    getAppInfo: () => Promise.resolve(appInfo),
    getTerminalCapability: () => Promise.resolve(terminalStatus),
    closeWindow: () => Promise.resolve(),
    sendNotification,
  };
  Object.defineProperty(window, 'heterarchyDesktop', {
    value: bridge,
    configurable: true,
    writable: true,
  });
}

describe('Desktop notification IPC & renderer helper boundaries', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
    Reflect.deleteProperty(window, 'heterarchyDesktop');
  });

  it('validates trusted caller, bounded title/body, unsupported runtime, and click behavior', () => {
    expect(DESKTOP_IPC_CHANNELS.SEND_NOTIFICATION).toBe('heterarchy:send-notification');

    expect(() =>
      handleDesktopNotificationIpc({
        isTrustedCaller: false,
        rawRequest: { title: 'ok', body: 'ok' },
        transport: { isSupported: () => true, show: vi.fn() },
        onClick: vi.fn(),
      }),
    ).toThrow(/Untrusted IPC caller/);

    expect(() => decodeDesktopNotificationRequest({ title: '   ', body: 'body' })).toThrow(
      WireDecodeError,
    );
    expect(() =>
      decodeDesktopNotificationRequest({
        title: 'x'.repeat(DESKTOP_NOTIFICATION_TITLE_MAX_CHARS + 1),
        body: 'body',
      }),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeDesktopNotificationRequest({
        title: 'title',
        body: 'y'.repeat(DESKTOP_NOTIFICATION_BODY_MAX_CHARS + 1),
      }),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeDesktopNotificationRequest({ title: 'bad\0title', body: 'body' }),
    ).toThrow(WireDecodeError);

    const unsupportedShow = vi.fn();
    expect(
      handleDesktopNotificationIpc({
        isTrustedCaller: true,
        rawRequest: { title: '토론 완료', body: '결론이 도출되었습니다.' },
        transport: { isSupported: () => false, show: unsupportedShow },
        onClick: vi.fn(),
      }),
    ).toBe(false);
    expect(unsupportedShow).not.toHaveBeenCalled();

    const focusSpy = vi.fn();
    const shown: Array<{ title: string; body: string; triggerClick: () => void }> = [];
    expect(
      handleDesktopNotificationIpc({
        isTrustedCaller: true,
        rawRequest: { title: '  토론 완료  ', body: '  요약 본문  ' },
        transport: {
          isSupported: () => true,
          show: (req, onClick) => {
            shown.push({ title: req.title, body: req.body, triggerClick: onClick });
          },
        },
        onClick: focusSpy,
      }),
    ).toBe(true);
    expect(shown).toHaveLength(1);
    expect(shown[0]?.title).toBe('토론 완료');
    expect(shown[0]?.body).toBe('요약 본문');
    shown[0]?.triggerClick();
    expect(focusSpy).toHaveBeenCalledTimes(1);
  });

  it('persists desktop notification preference and safely triggers or falls back', async () => {
    expect(areDesktopNotificationsEnabled()).toBe(true);
    setDesktopNotificationsEnabled(false);
    expect(window.localStorage.getItem(DESKTOP_NOTIFICATIONS_ENABLED_KEY)).toBe('false');
    expect(areDesktopNotificationsEnabled()).toBe(false);

    const sendSpy = vi.fn(() => Promise.resolve(true));
    installDesktopBridgeStub(sendSpy);
    expect(await triggerDesktopNotification('제목', '본문')).toBe(false);
    expect(sendSpy).not.toHaveBeenCalled();

    setDesktopNotificationsEnabled(true);
    const overLongTitle = 'T'.repeat(DESKTOP_NOTIFICATION_TITLE_MAX_CHARS + 20);
    const overLongBody = 'B'.repeat(DESKTOP_NOTIFICATION_BODY_MAX_CHARS + 30);
    expect(await triggerDesktopNotification(overLongTitle, overLongBody)).toBe(true);
    expect(sendSpy).toHaveBeenCalledWith({
      title: 'T'.repeat(DESKTOP_NOTIFICATION_TITLE_MAX_CHARS),
      body: 'B'.repeat(DESKTOP_NOTIFICATION_BODY_MAX_CHARS),
    });

    const dedupeSpy = vi.fn(() => Promise.resolve(true));
    installDesktopBridgeStub(dedupeSpy);
    const dedupeKey = `disc-epoch:server-round:${String(Date.now())}`;
    expect(
      await triggerDesktopNotification('토론 완료', '1회차 — 결론', {
        category: 'discussion',
        epochNumber: 1,
        dedupeKey,
      }),
    ).toBe(true);
    expect(
      await triggerDesktopNotification('중복 토론 완료', '1회차 — 결론', {
        category: 'discussion',
        epochNumber: 1,
        dedupeKey,
      }),
    ).toBe(false);
    expect(dedupeSpy).toHaveBeenCalledTimes(1);

    installDesktopBridgeStub(() => Promise.reject(new Error('IPC error')));
    expect(await triggerDesktopNotification('제목', '본문')).toBe(false);

    Reflect.deleteProperty(window, 'heterarchyDesktop');
    expect(await triggerDesktopNotification('제목', '본문')).toBe(false);
  });

  it('deduplicates native delivery in the shared main process across renderer windows', () => {
    const show = vi.fn();
    const request = {
      title: '토론 완료',
      body: '1회차 — 결론',
      dedupeKey: `disc-epoch:window-test:${String(Date.now())}:${String(Math.random())}`,
    };
    const invoke = (): boolean =>
      handleDesktopNotificationIpc({
        isTrustedCaller: true,
        rawRequest: request,
        transport: { isSupported: () => true, show },
        onClick: vi.fn(),
      });

    expect(invoke()).toBe(true);
    expect(invoke()).toBe(true);
    expect(show).toHaveBeenCalledTimes(1);
  });

  it('keeps failed read and delete mutations available for retry', async () => {
    const store = new NotificationCenterStore();
    const item = store.pushIfNew({
      title: '토론 완료',
      body: '1회차 — 결론',
      category: 'discussion',
      dedupeKey: 'disc-epoch:retry-test:1',
      toastDurationMs: 0,
    });
    if (item === null) {
      throw new Error('initial notification should be inserted');
    }
    expect(
      store.pushIfNew({
        title: '중복 토론 완료',
        body: '중복 본문',
        category: 'discussion',
        dedupeKey: 'disc-epoch:retry-test:1',
      }),
    ).toBeNull();

    let readAttempts = 0;
    let deleteAttempts = 0;
    const transport: NotificationPubSubTransport = {
      listConsoleNotifications: () =>
        Promise.resolve({
          redisConnected: true,
          channel: 'test',
          retentionDays: 3,
          items: [],
        }),
      publishConsoleNotification: () => Promise.reject(new Error('unexpected publish')),
      markConsoleNotificationRead: () => {
        readAttempts += 1;
        if (readAttempts === 1) {
          return Promise.reject(new Error('temporary read failure'));
        }
        return Promise.resolve({ ok: true, redisConnected: true, unreadCount: 0 });
      },
      markAllConsoleNotificationsRead: () =>
        Promise.resolve({
          ok: true,
          redisConnected: true,
          unreadCount: 0,
        }),
      deleteConsoleNotification: () => {
        deleteAttempts += 1;
        if (deleteAttempts === 1) {
          return Promise.reject(new Error('temporary delete failure'));
        }
        return Promise.resolve({ ok: true, redisConnected: true, unreadCount: 0 });
      },
      clearConsoleNotifications: () =>
        Promise.resolve({
          ok: true,
          redisConnected: true,
          unreadCount: 0,
        }),
      streamConsoleNotifications: async (_onEvent, signal) => {
        await new Promise<void>((resolve) => {
          if (signal === undefined || signal.aborted) {
            resolve();
            return;
          }
          signal.addEventListener('abort', () => resolve(), { once: true });
        });
      },
    };
    const disconnect = store.connectPubSub(transport);
    try {
      expect(await store.markRead(item.id)).toBe(false);
      expect(store.getSnapshot().items[0]?.read).toBe(false);
      expect(await store.markRead(item.id)).toBe(true);
      expect(store.getSnapshot().items[0]?.read).toBe(true);

      expect(await store.removeItem(item.id)).toBe(false);
      expect(store.getSnapshot().items).toHaveLength(1);
      expect(await store.removeItem(item.id)).toBe(true);
      expect(store.getSnapshot().items).toHaveLength(0);
      expect(readAttempts).toBe(2);
      expect(deleteAttempts).toBe(2);
    } finally {
      disconnect();
    }
  });
});

describe('Discussion v2 decoders & GatewayClient boundaries', () => {
  it('normalizes legacy v1 sessions cleanly and rejects malformed v2 payloads', () => {
    const legacy = decodeDiscussionSessionResponse(makeLegacySessionWire());
    expect(legacy.activeSteps).toEqual([]);
    expect(legacy.steps[0]?.blindParallel).toBe(false);
    expect(legacy.turns[0]?.latencyMs).toBeNull();
    expect(legacy.personas).toEqual({ a: null, moderator: null, b: null });
    expect(legacy.parentSessionId).toBeNull();
    expect(legacy.forkedFromTurnSeq).toBeNull();
    expect(legacy.branchLabel).toBeNull();
    expect(legacy.quotaExhaustedRole).toBeNull();
    expect(legacy.adrReceipt).toBeNull();
    expect(legacy.compactions).toEqual([]);

    const nullCompactions = decodeDiscussionSessionResponse(
      makeLegacySessionWire({ compactions: null }),
    );
    expect(nullCompactions.compactions).toEqual([]);

    expect(() =>
      decodeDiscussionSessionResponse(
        makeLegacySessionWire({
          compactions: [
            {
              compactionId: 'c1',
              roundIndex: 1,
              upToTurnSeq: 1,
              source: 'invalid_source',
              headline: 'bad',
              summaryMarkdown: 'bad',
              promptChars: 100,
              promptBytes: 100,
              budgetChars: 160_000,
              budgetBytes: 204_800,
              anchoredTurnSeqs: [1],
              omittedTurnSeqs: [],
              createdAtMs: 100,
            },
          ],
        }),
      ),
    ).toThrow(WireDecodeError);

    const runningActiveStep = {
      stepIndex: 0,
      role: 'a',
      model: 'gemini-4-carbon',
      label: 'A 초안',
      title: '참가자 A 초안',
      round: 1,
    };
    const fallbackActiveSteps = decodeDiscussionSessionResponse(
      makeLegacySessionWire({ status: 'running', activeStep: runningActiveStep }),
    );
    expect(fallbackActiveSteps.activeSteps).toHaveLength(1);
    expect(fallbackActiveSteps.activeSteps?.[0]?.role).toBe('a');

    expect(() =>
      decodeDiscussionPersonaListResponse({
        personas: [
          {
            personaId: 'bad',
            displayName: 'Bad',
            description: 'desc',
            roleScope: 'observer',
            instructions: '',
            seats: null,
            builtIn: false,
            updatedAtMs: 1,
          },
        ],
      }),
    ).toThrow(WireDecodeError);

    expect(() =>
      decodeDiscussionPlanHandoffResponse({
        sessionId: 's1',
        moderatorModel: 'gpt-6.2-sol',
        planTitle: 'Plan',
        planPrompt: 'Do work',
        recommendedMode: 'invalid-mode',
        citedPaths: [],
        generatedAtMs: 10,
      }),
    ).toThrow(WireDecodeError);

    expect(() =>
      decodeDiscussionSourceSnippetResponse({
        relativePath: 'src/a.ts',
        startLine: 1,
        endLine: 1,
        totalLines: 1,
        lines: [{ lineNumber: 0, content: 'invalid line number' }],
      }),
    ).toThrow(WireDecodeError);
  });

  it('serializes and decodes all Discussion v2 persona, lifecycle, ADR, and citation endpoints', async () => {
    const personaWire = {
      personaId: 'triad-audit',
      displayName: '3인 공방 감사 팩',
      description: '구현 vs 레드팀 vs 의장',
      roleScope: 'triad',
      instructions: '',
      seats: { a: 'pragmatic-builder', moderator: 'rfc-chief-architect', b: 'security-redteam' },
      builtIn: true,
      updatedAtMs: 100,
    };
    const sessionV2Wire = makeLegacySessionWire({
      sessionId: 'disc-branch-2',
      title: 'Branch 캐시 전략 대안',
      parentSessionId: 'disc-root-1',
      forkedFromTurnSeq: 2,
      branchLabel: '캐시 전략 대안',
      quotaExhaustedRole: 'b',
      personas: {
        a: { personaId: 'pragmatic-builder', displayName: '실용주의 엔지니어', instructions: 'inst' },
        moderator: null,
        b: null,
      },
      activeSteps: [
        { stepIndex: 0, role: 'a', model: 'gemini-4-carbon', label: 'A 블라인드', title: 'A 발제', round: 1 },
        { stepIndex: 1, role: 'b', model: 'gpt-6-astra', label: 'B 블라인드', title: 'B 발제', round: 1 },
      ],
      adrReceipt: {
        noteId: 'note-1',
        path: 'ADR/001.md',
        contentHash: 'sha256-abc',
        wikilink: '[[001]]',
        savedAtMs: 999,
      },
    });

    const { client, calls } = makeGatewayClient((call) => {
      if (call.url.endsWith('/discussion/personas') && call.method === 'GET') {
        return { json: { personas: [personaWire] } };
      }
      if (call.url.endsWith('/discussion/personas') && call.method === 'POST') {
        return { status: 201, json: personaWire };
      }
      if (call.url.includes('/discussion/personas/') && call.method === 'DELETE') {
        return { json: { personaId: 'custom-p', deleted: true } };
      }
      if (call.url.endsWith('/plan-handoff')) {
        return {
          json: {
            sessionId: 'disc-branch-2',
            moderatorModel: 'gpt-6.2-sol',
            planTitle: '구현 계획',
            planPrompt: '단계별 구현',
            recommendedMode: 'swarm',
            citedPaths: ['src/main/index.ts#L1-L20'],
            generatedAtMs: 500,
          },
        };
      }
      if (call.url.endsWith('/adr-draft')) {
        return {
          json: {
            sessionId: 'disc-branch-2',
            moderatorModel: 'gpt-6.2-sol',
            title: 'ADR-01',
            suggestedPath: 'ADR/ADR-01.md',
            tags: ['architecture', 'discussion'],
            markdownBody: '# 결정',
            approvalToken: 'adr-tok-123',
            generatedAtMs: 510,
          },
        };
      }
      if (call.url.endsWith('/adr-commit')) {
        return {
          json: {
            sessionId: 'disc-branch-2',
            receipt: {
              noteId: 'note-1',
              path: 'ADR/ADR-01.md',
              contentHash: 'hash-1',
              wikilink: '[[ADR-01]]',
              savedAtMs: 520,
            },
          },
        };
      }
      if (call.url.endsWith('/verify-citations')) {
        return {
          json: {
            items: [
              {
                rawTarget: 'src/main/index.ts#L10-L20',
                kind: 'file',
                verified: true,
                relativePath: 'src/main/index.ts',
                startLine: 10,
                endLine: 20,
                totalLines: 200,
                reason: null,
              },
            ],
          },
        };
      }
      if (call.url.endsWith('/source-snippet')) {
        return {
          json: {
            relativePath: 'src/main/index.ts',
            startLine: 10,
            endLine: 11,
            totalLines: 200,
            lines: [
              { lineNumber: 10, content: 'const a = 1;' },
              { lineNumber: 11, content: 'export { a };' },
            ],
          },
        };
      }
      if (call.url.endsWith('/compactions') && call.method === 'POST') {
        return {
          json: {
            ...sessionV2Wire,
            compactions: [
              {
                compactionId: 'cmp-mod-1',
                roundIndex: 1,
                upToTurnSeq: 1,
                source: 'moderator',
                headline: '보안 경계 정밀 압축',
                summaryMarkdown: '## 합의된 핵심 결정\n- 경계 검증 강화',
                promptChars: 2400,
                promptBytes: 3200,
                budgetChars: 160_000,
                budgetBytes: 204_800,
                anchoredTurnSeqs: [1],
                omittedTurnSeqs: [],
                createdAtMs: 1_795_000_001_000,
              },
            ],
          },
        };
      }
      return { json: sessionV2Wire };
    });

    const list = await client.listDiscussionPersonas();
    expect(list.personas[0]?.seats?.moderator).toBe('rfc-chief-architect');

    const upserted = await client.upsertDiscussionPersona({ tomlContent: 'id = "x"' });
    expect(decodeDiscussionPersonaItem(upserted).personaId).toBe('triad-audit');

    const overwritten = await client.upsertDiscussionPersona({
      fileName: 'pack-custom.toml',
      tomlContent: 'id = "pack-custom"',
      overwrite: true,
    });
    expect(decodeDiscussionPersonaItem(overwritten).personaId).toBe('triad-audit');

    const deleted = await client.deleteDiscussionPersona('custom p');
    expect(deleted.deleted).toBe(true);

    const created = await client.createDiscussion({
      requestId: 'r1',
      goal: 'goal',
      presetId: 'blind-parallel-debate',
      maxRounds: 4,
      models: SAMPLE_MODELS,
      personas: { a: 'pragmatic-builder' },
      enableWebSearch: true,
      attachedSkills: [],
      workspaceId: null,
      workspaceName: null,
      workspacePath: null,
    });
    expect(created.activeSteps).toHaveLength(2);
    expect(created.quotaExhaustedRole).toBe('b');

    await client.updateDiscussion('disc-branch-2', {
      adrReceipt: {
        noteId: 'note-1',
        path: 'ADR/001.md',
        contentHash: 'sha256-abc',
        wikilink: '[[001]]',
        savedAtMs: 999,
      },
    });
    const resumed = await client.resumeDiscussionSession('disc-branch-2', { models: SAMPLE_MODELS });
    expect(resumed.branchLabel).toBe('캐시 전략 대안');

    const forked = await client.forkDiscussionSession('disc-root-1', {
      upToTurnSeq: 2,
      branchLabel: '캐시 전략 대안',
      steeringPrompt: 'Redis 대신 SQLite WAL로 비교',
    });
    expect(forked.forkedFromTurnSeq).toBe(2);

    const plan = await client.planDiscussionHandoff('disc-branch-2');
    expect(decodeDiscussionPlanHandoffResponse(plan).recommendedMode).toBe('swarm');

    const adrDraft = await client.createDiscussionAdrDraft('disc-branch-2', { projectSlug: 'page' });
    expect(decodeDiscussionAdrDraftResponse(adrDraft).approvalToken).toBe('adr-tok-123');

    const adrCommit = await client.commitDiscussionAdr('disc-branch-2', {
      title: 'ADR-01',
      path: 'ADR/ADR-01.md',
      tags: ['architecture'],
      markdownBody: '# 결정',
      approvalToken: 'adr-tok-123',
      humanApproved: true,
    });
    expect(decodeCommitDiscussionAdrResponse(adrCommit).receipt.wikilink).toBe('[[ADR-01]]');

    const verified = await client.verifyDiscussionCitations({
      workspacePath: '/Users/dev/heterarchy-page',
      targets: ['src/main/index.ts#L10-L20'],
    });
    expect(decodeVerifyDiscussionCitationsResponse(verified).items[0]?.verified).toBe(true);

    const snippet = await client.readDiscussionSourceSnippet({
      workspacePath: '/Users/dev/heterarchy-page',
      relativePath: 'src/main/index.ts',
      startLine: 10,
      endLine: 11,
    });
    expect(snippet.lines[1]?.content).toBe('export { a };');

    const compacted = await client.createDiscussionCompaction('disc-branch-2', {
      focusNote: '  보안 경계 집중  ',
    });
    expect(compacted.compactions).toHaveLength(1);
    expect(compacted.compactions?.[0]?.source).toBe('moderator');

    await client.createDiscussionCompaction('disc-branch-2', { focusNote: '   ' });

    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'GET https://gw.test/diagnostics/console/discussion/personas',
      'POST https://gw.test/diagnostics/console/discussion/personas',
      'POST https://gw.test/diagnostics/console/discussion/personas',
      'DELETE https://gw.test/diagnostics/console/discussion/personas/custom%20p',
      'POST https://gw.test/diagnostics/console/discussions',
      'PATCH https://gw.test/diagnostics/console/discussions/disc-branch-2',
      'POST https://gw.test/diagnostics/console/discussions/disc-branch-2/resume',
      'POST https://gw.test/diagnostics/console/discussions/disc-root-1/fork',
      'POST https://gw.test/diagnostics/console/discussions/disc-branch-2/plan-handoff',
      'POST https://gw.test/diagnostics/console/discussions/disc-branch-2/adr-draft',
      'POST https://gw.test/diagnostics/console/discussions/disc-branch-2/adr-commit',
      'POST https://gw.test/diagnostics/console/discussion/verify-citations',
      'POST https://gw.test/diagnostics/console/discussion/source-snippet',
      'POST https://gw.test/diagnostics/console/discussions/disc-branch-2/compactions',
      'POST https://gw.test/diagnostics/console/discussions/disc-branch-2/compactions',
    ]);
    expect(calls[13]?.body).toEqual({ focusNote: '보안 경계 집중' });
    expect(calls[14]?.body).toEqual({ focusNote: null });
    expect(calls[1]?.body).toEqual({ fileName: null, tomlContent: 'id = "x"', overwrite: false });
    expect(calls[2]?.body).toEqual({
      fileName: 'pack-custom.toml',
      tomlContent: 'id = "pack-custom"',
      overwrite: true,
    });
    expect(calls[4]?.body).toMatchObject({
      personas: { a: 'pragmatic-builder', moderator: null, b: null, triadPersonaId: null },
    });
    expect(calls[5]?.body).toMatchObject({ title: null, favorite: null });
    expect(calls[7]?.body).toEqual({
      upToTurnSeq: 2,
      branchLabel: '캐시 전략 대안',
      steeringPrompt: 'Redis 대신 SQLite WAL로 비교',
      models: null,
    });
  });

  it('unwraps CLI directives, raw JSON synthesis envelopes, and double-escaped newlines for plans and ADRs without corrupting code spans', () => {
    const rawPlan = [
      '::browser-complete{title="Plan Ready"}',
      '',
      '{"planTitle":"인증 경계 정리 계획","planPrompt":"## 1. 목표\\\\n- `src/auth.ts` 검증\\\\n- 테스트 보강","citedPaths":["src/auth.ts"]}',
    ].join('\n');

    const unwrappedPlan = unwrapPlanPromptText(rawPlan);
    expect(unwrappedPlan.planTitle).toBe('인증 경계 정리 계획');
    expect(unwrappedPlan.citedPaths).toEqual(['src/auth.ts']);
    expect(unwrappedPlan.planPrompt).toBe('## 1. 목표\n- `src/auth.ts` 검증\n- 테스트 보강');

    // Genuine multi-line Markdown containing literal `\n` inside inline code must remain untouched.
    const normalMarkdown = '## 1. 파서\n- `split("\\n")` 동작을 유지합니다.\n- 회귀 테스트 추가';
    expect(unwrapPlanPromptText(normalMarkdown).planPrompt).toBe(normalMarkdown);

    // ADR fallback envelope wrapping raw JSON with double-escaped newlines.
    const rawAdrBody = [
      '# 1. 배경',
      '::browser-complete{title="ADR Ready"}',
      '# 2. 합의된 아키텍처 결정',
      '{"title":"멀티청크 보드 프로토콜 ADR","suggestedPath":"ADR/heterarchy/adr-board-chunking.md","tags":["dag","sqlite"],"markdownBody":"## 결정\\\\n15KB 단위 멀티청크로 분할합니다."}',
    ].join('\n');

    const unwrappedAdr = unwrapAdrDraftFields({
      title: 'Fallback Title',
      suggestedPath: 'ADR/fallback.md',
      tags: ['fallback'],
      markdownBody: rawAdrBody,
    });
    expect(unwrappedAdr).toEqual({
      title: '멀티청크 보드 프로토콜 ADR',
      suggestedPath: 'ADR/heterarchy/adr-board-chunking.md',
      tags: ['dag', 'sqlite'],
      markdownBody: '## 결정\n15KB 단위 멀티청크로 분할합니다.',
    });
  });
});
