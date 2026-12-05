import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/App';
import {
  decodeDiscussionPlanHandoffStreamFrame,
  decodeEnsureConsoleProjectScopeResponse,
} from '../../src/renderer/api/decoders';
import { GatewayClient, GatewayHttpError } from '../../src/renderer/api/gatewayClient';
import type {
  DiscussionHarnessTemplate,
  DiscussionPlanHandoffStreamFrame,
  DiscussionSessionResponse,
} from '../../src/renderer/api/types';
import { RealtimeSyncStore } from '../../src/renderer/stores/realtimeSyncStore';
import { StreamBufferStore } from '../../src/renderer/stores/streamBufferStore';
import {
  IdentityParseError,
  parseActivityId,
  parseAssignmentId,
  parseGoalId,
  parseLocationId,
  parseNodeId,
  parseProfileId,
  parseProfileRevision,
  parseRequestId,
  parseSwarmBoardSeq,
  parseSwarmChannelId,
  parseSwarmMemberId,
  parseSwarmMessageId,
  parseSwarmRunId,
  parseWorkspaceId,
} from '../../src/shared/ids';
import type { DesktopAppInfo, HeterarchyDesktopBridge, TerminalCapabilityStatus } from '../../src/shared/ipc';

afterEach(() => {
  cleanup();
});

const PROJECT_ID = parseWorkspaceId('fa4d3418-6e8c-4ffe-8a6a-b645a7c20a34');
const LOCATION_ID = parseLocationId('10fa7019-aa41-4e67-a4a0-8095873028c8');
const RUN_ID = parseSwarmRunId('22222222-2222-4222-8222-222222222222');
const CHANNEL_ID = parseSwarmChannelId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
const PROFILE_ID = parseProfileId('55555555-5555-4555-8555-555555555555');
const ACTIVITY_ID = parseActivityId('88888888-8888-4888-8888-888888888888');
const GOAL_ID = parseGoalId('33333333-3333-4333-8333-333333333333');
const NODE_ID = parseNodeId('44444444-4444-4444-8444-444444444444');
const REQUEST_ID = parseRequestId('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
const HOST_PATH = '/workspace/herterarchy';
const FORGE_LOCATOR = `hf1:${LOCATION_ID}:1:aGVydGVyYXJjaHk`;

function makeStubBridge(): HeterarchyDesktopBridge {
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
    pickDirectory: vi.fn(() => Promise.resolve(HOST_PATH)),
    getAppInfo: vi.fn(() => Promise.resolve(appInfo)),
    getTerminalCapability: vi.fn(() => Promise.resolve(terminalStatus)),
    closeWindow: vi.fn(() => Promise.resolve()),
  };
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
        description: '기본 3자 심층 토론',
        defaultMaxRounds: 3,
      },
    ],
    defaultMaxRounds: 3,
    system: {
      participantPreamble: '읽기 전용 근거 검증',
      untrustedTurnsGuard: '신뢰 경계 규약',
      citationHarness: '인용 규약',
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
        blindParallel: false,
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
        blindParallel: false,
        convergenceGate: false,
        shortLabel: 'B 검토',
        title: '참가자 B 검토',
        instruction: '검토 작성',
      },
      {
        stepIndex: 2,
        round: 2,
        role: 'moderator',
        opening: false,
        blindParallel: false,
        convergenceGate: true,
        shortLabel: '결론',
        title: '중재자 결론',
        instruction: '최종 결론',
      },
    ],
    adaptiveRoundSteps: [],
    humanFollowupSteps: [],
    injectedSteeringStep: {
      role: 'moderator',
      shortLabel: '스티어링',
      title: '방향 전환',
      instruction: '전환',
    },
  };
}

function makeCompletedDiscussion(workspacePath: string | null): DiscussionSessionResponse {
  return {
    sessionId: 'disc-dag-handoff-1',
    requestId: 'req-disc-dag-1',
    title: 'DAG 스코프 자동 바인딩 검증',
    goal: 'DAG 실행 시 워크스페이스 스코프 자동 등록',
    presetId: 'standard-debate',
    harnessVersion: '2.0.0',
    status: 'completed',
    workspaceId: PROJECT_ID,
    workspaceName: 'herterarchy',
    workspacePath,
    models: {
      a: { id: 'gpt-6.2-sol', modelId: 'gpt-6.2-sol', provider: 'codex', effect: 'high', label: 'GPT 6.2 Sol' },
      moderator: { id: 'gpt-6.2-sol', modelId: 'gpt-6.2-sol', provider: 'codex', effect: 'high', label: 'GPT 6.2 Sol' },
      b: { id: 'gemini-4-carbon', modelId: 'gemini-4-carbon', provider: 'agy', effect: 'high', label: 'Gemini 4 Carbon' },
    },
    personas: { a: null, moderator: null, b: null },
    attachedSkills: [],
    enableWebSearch: true,
    roundCounter: 2,
    maxRounds: 3,
    steps: [
      {
        stepIndex: 0,
        round: 1,
        role: 'a',
        opening: true,
        blindParallel: false,
        convergenceGate: false,
        isSteering: false,
        shortLabel: 'A 초안',
        title: '참가자 A 초안',
        instruction: '초안 작성',
        status: 'completed',
      },
      {
        stepIndex: 1,
        round: 2,
        role: 'moderator',
        opening: false,
        blindParallel: false,
        convergenceGate: true,
        isSteering: false,
        shortLabel: '결론',
        title: '중재자 결론',
        instruction: '최종 결론',
        status: 'completed',
      },
    ],
    activeStep: null,
    activeSteps: [],
    turns: [
      {
        turnSeq: 1,
        role: 'a',
        model: 'gpt-6.2-sol',
        text: '1단계 분석: `src/renderer/App.tsx`에서 스코프를 자동 프로비저닝합니다.',
        reasoningSummary: null,
        jobId: 'job-1',
        roundIndex: 1,
        stepLabel: 'A 초안',
        isSteering: false,
        events: [],
        createdAtMs: 1_795_000_000_100,
      },
      {
        turnSeq: 2,
        role: 'moderator',
        model: 'gpt-6.2-sol',
        text: '합의 결론: DAG 실행 전 `ensureConsoleProjectScope`를 호출하고 `DagStudioCanvasView`로 직행합니다.',
        reasoningSummary: null,
        jobId: 'job-2',
        roundIndex: 2,
        stepLabel: '결론',
        isSteering: false,
        events: [],
        createdAtMs: 1_795_000_000_200,
      },
    ],
    liveEvents: [],
    unavailableMessage: null,
    stoppedByUser: false,
    pendingInterventionsCount: 0,
    favorite: false,
    revision: 3,
    startedAtMs: 1_795_000_000_000,
    stepStartedAtMs: null,
    createdAtMs: 1_795_000_000_000,
    updatedAtMs: 1_795_000_000_200,
  };
}

function makeSseStream(chunks: readonly string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeProfileWire(cliEngine: 'codex' | 'agy', modelId: string, effect: string): unknown {
  return {
    profileId: PROFILE_ID,
    requestId: REQUEST_ID,
    stableName: `composer-${cliEngine}-profile`,
    displayName: `${modelId} · ${effect}`,
    providerFamily: 'unbound',
    preferredModel: modelId,
    preferredReasoning: effect,
    baseCapabilities: [],
    lifecycleState: 'active',
    creationOrigin: 'user_manual',
    createdAtMs: 1_795_000_000_000,
    updatedAtMs: 1_795_000_000_000,
    lastUsedAtMs: null,
    revision: parseProfileRevision(1),
    executionPreference: {
      cliEngine,
      preferredModel: modelId,
      preferredReasoning: effect,
      capabilities: [],
      rolePromptDigestHex: null,
    },
  };
}

function makeCliSettingsWire(): unknown {
  return {
    tools: [
      {
        tool: 'codex',
        display_name: 'Codex CLI',
        configured_path: null,
        effective_path: '/usr/bin/codex',
        source: 'path',
        detected_candidates: ['/usr/bin/codex'],
        executable_valid: true,
        version: '1.0.0',
        login_state: 'logged_in',
        login_detail: 'authenticated',
        json_stream_mode: 'jsonl',
        notes: [],
      },
      {
        tool: 'agy',
        display_name: 'Antigravity CLI',
        configured_path: null,
        effective_path: '/usr/bin/agy',
        source: 'path',
        detected_candidates: ['/usr/bin/agy'],
        executable_valid: true,
        version: '1.0.0',
        login_state: 'logged_in',
        login_detail: 'authenticated',
        json_stream_mode: 'jsonl',
        notes: [],
      },
    ],
    detected_at_ms: 1_795_000_000_000,
  };
}

function makeSwarmRunWire(state: 'ACTIVE' | 'SETTLED' = 'ACTIVE'): Record<string, unknown> {
  return {
    swarmRunId: RUN_ID,
    workspaceId: PROJECT_ID,
    title: 'Planned DAG execution',
    mode: { kind: 'STANDALONE', hybridTarget: null },
    state,
    maxMembers: 3,
    maxSpawnDepth: 0,
    maxTotalTurns: 3,
    totalTurnsUsed: 0,
    requiredVerifierQuorum: 1,
    allowWorkerAllMention: false,
    baselineCommitOid: 'a'.repeat(40),
    baselineTreeBlake3Hex: 'b'.repeat(64),
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    stallNudgeCount: 0,
    settlementRequestId: null,
    revision: 1,
    createdAtMs: 1_795_000_000_000,
    updatedAtMs: 1_795_000_000_000,
    replayed: false,
  };
}

function readStringField(record: Readonly<Record<string, unknown>>, key: string): string {
  const val = record[key];
  return typeof val === 'string' ? val : '';
}

describe('Moderator Plan Handoff SSE + Console Project Scope Auto-Provisioning', () => {
  it('decodes started -> live_event -> done frames and surfaces stream error/truncation rejections', async () => {
    const frames: DiscussionPlanHandoffStreamFrame[] = [];
    const sseBody = makeSseStream([
      'event: started\ndata: {"sessionId":"disc-1","runId":"run-1","moderatorModel":"gpt-6.2-sol","effect":"high","turnCount":4,"citedPaths":["src/renderer/App.tsx"],"promptChars":1240,"startedAtMs":1795000000000}\n\n',
      'event: live_event\ndata: {"sessionId":"disc-1","runId":"run-1","elapsedMs":420,"event":{"sequence":1,"eventType":"item.started","itemType":"reasoning","status":"in_progress","actionKind":"thinking","actionLabel":"계획 추론 중","detail":"App.tsx 검사","reasoningSummary":"워크스페이스 스코프 바인딩 경로 검토","textPreview":null}}\n\n',
      'event: done\ndata: {"sessionId":"disc-1","moderatorModel":"gpt-6.2-sol","planTitle":"DAG 스코프 자동 바인딩","planPrompt":"1. ensureScope 구현\\n2. DagStudioCanvasView 직행","recommendedMode":"dag","citedPaths":["src/renderer/App.tsx"],"generatedAtMs":1795000002500}\n\n',
    ]);

    const capturedRequests: Array<{ readonly url: string; readonly body: string | null }> = [];
    const client = new GatewayClient({
      baseUrl: 'https://gw.test',
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        capturedRequests.push({
          url,
          body: typeof init?.body === 'string' ? init.body : null,
        });
        return Promise.resolve(
          new Response(sseBody, {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream' },
          }),
        );
      },
    });

    const result = await client.streamDiscussionPlanHandoff(
      'disc-1',
      { additionalInstructions: 'DAG 우선' },
      (frame) => {
        frames.push(frame);
      },
    );

    expect(capturedRequests[0]?.url).toBe(
      'https://gw.test/diagnostics/console/discussions/disc-1/plan-handoff/stream',
    );
    expect(capturedRequests[0]?.body).toBe(JSON.stringify({ additionalInstructions: 'DAG 우선' }));
    expect(frames).toHaveLength(3);
    expect(frames[0]?.kind).toBe('started');
    expect(frames[1]?.kind).toBe('live_event');
    expect(frames[2]?.kind).toBe('done');
    if (frames[1]?.kind === 'live_event') {
      expect(frames[1].data.elapsedMs).toBe(420);
      expect(frames[1].data.event.reasoningSummary).toBe('워크스페이스 스코프 바인딩 경로 검토');
    }
    expect(result.recommendedMode).toBe('dag');
    expect(result.planTitle).toBe('DAG 스코프 자동 바인딩');

    // Error SSE frame throws GatewayHttpError(503, code, message, retryable)
    const errClient = new GatewayClient({
      baseUrl: 'https://gw.test',
      fetchImpl: () =>
        Promise.resolve(
          new Response(
            makeSseStream([
              'event: error\ndata: {"sessionId":"disc-1","code":"RUNNER_FAILED","message":"Moderator timed out","retryable":true}\n\n',
            ]),
            { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
          ),
        ),
    });

    await expect(
      errClient.streamDiscussionPlanHandoff('disc-1', {}, () => undefined),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof GatewayHttpError &&
        err.status === 503 &&
        err.code === 'RUNNER_FAILED' &&
        err.message === 'Moderator timed out' &&
        err.retryable,
    );

    // Truncated SSE stream without done throws STREAM_ENDED_WITHOUT_DONE
    const truncatedClient = new GatewayClient({
      baseUrl: 'https://gw.test',
      fetchImpl: () =>
        Promise.resolve(
          new Response(
            makeSseStream([
              'event: started\ndata: {"sessionId":"disc-1","runId":"run-1","moderatorModel":"gpt-6.2-sol","effect":"high","turnCount":2,"citedPaths":[],"promptChars":500,"startedAtMs":1795000000000}\n\n',
            ]),
            { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
          ),
        ),
    });

    await expect(
      truncatedClient.streamDiscussionPlanHandoff('disc-1', {}, () => undefined),
    ).rejects.toMatchObject({
      name: 'GatewayHttpError',
      status: 502,
      code: 'STREAM_ENDED_WITHOUT_DONE',
    });

    expect(
      decodeDiscussionPlanHandoffStreamFrame({
        event: 'keepalive',
        id: null,
        retry: null,
        data: '{}',
      }),
    ).toBeNull();
  });

  it('decodes EnsureConsoleProjectScopeResponse with branded identities and rejects invalid IDs', () => {
    const valid = decodeEnsureConsoleProjectScopeResponse({
      projectId: PROJECT_ID,
      workspaceId: PROJECT_ID,
      displayName: 'herterarchy',
      hostPath: HOST_PATH,
      locationId: LOCATION_ID,
      locationRevision: 1,
      workspaceRevision: 2,
      locator: FORGE_LOCATOR,
      scopeRevision: 3,
      generation: 1,
      active: true,
    });
    expect(valid.workspaceId).toBe(PROJECT_ID);
    expect(valid.hostPath).toBe(HOST_PATH);
    expect(valid.active).toBe(true);

    expect(() =>
      decodeEnsureConsoleProjectScopeResponse({
        projectId: PROJECT_ID,
        workspaceId: '00000000-0000-0000-0000-000000000000',
        displayName: 'herterarchy',
        hostPath: HOST_PATH,
        locationId: LOCATION_ID,
        locationRevision: 1,
        workspaceRevision: 1,
        locator: FORGE_LOCATOR,
        scopeRevision: 1,
        generation: 1,
        active: true,
      }),
    ).toThrow(IdentityParseError);
  });

  it('auto-provisions Console Project scope on DAG launch, preserves hostPath, and opens DagStudioCanvasView directly', async () => {
    const user = userEvent.setup();
    let ensureScopeAttempts = 0;
    const createSwarmCalls: string[] = [];
    const dispatchCalls: string[] = [];
    const chatPayloads: unknown[] = [];
    const createdMembers = new Map<
      string,
      { readonly memberId: string; readonly rosterName: string; readonly roleKind: string }
    >();

    const gatewayFetch: typeof fetch = vi.fn<typeof fetch>((input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? 'GET';
      const rawBody = typeof init?.body === 'string' ? init.body : '';

      if (url.endsWith('/healthz')) {
        return Promise.resolve(jsonResponse({ status: 'alive', request_id: 'req-hz' }));
      }
      if (url.endsWith('/diagnostics/console/projects') && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            projects: [
              {
                project_id: PROJECT_ID,
                display_name: 'herterarchy',
                host_path: HOST_PATH,
                created_at_ms: 1_795_000_000_000,
                updated_at_ms: 1_795_000_000_000,
              },
            ],
          }),
        );
      }
      if (url.endsWith(`/diagnostics/console/projects/${PROJECT_ID}/ensure-scope`) && method === 'POST') {
        ensureScopeAttempts += 1;
        // Simulate bootstrap background check hitting transient 503 while project stays local draft,
        // then succeeding on-demand when the user launches Planned DAG Execution.
        if (ensureScopeAttempts === 1) {
          return Promise.resolve(
            jsonResponse({ code: 'BOOTSTRAP_PENDING', message: 'Transient boot error' }, 503),
          );
        }
        return Promise.resolve(
          jsonResponse({
            projectId: PROJECT_ID,
            workspaceId: PROJECT_ID,
            displayName: 'herterarchy',
            hostPath: HOST_PATH,
            locationId: LOCATION_ID,
            locationRevision: 1,
            workspaceRevision: 1,
            locator: FORGE_LOCATOR,
            scopeRevision: 1,
            generation: 1,
            active: true,
          }),
        );
      }
      if (url.endsWith('/forges/locations/list')) {
        return Promise.resolve(jsonResponse({ forge_api: 1, request_id: REQUEST_ID, ok: true, result: { entries: [] } }));
      }
      if (url.endsWith('/orchestrations/workspaces/scopes')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url.endsWith('/diagnostics/console/item-metadata')) {
        return Promise.resolve(jsonResponse({ items: [] }));
      }
      if (url.endsWith('/orchestrations/profiles?limit=64')) {
        return Promise.resolve(
          jsonResponse([
            makeProfileWire('codex', 'gpt-6.2-sol', 'high'),
            makeProfileWire('agy', 'claude-sonnet-5-5', 'high'),
          ]),
        );
      }
      if (url.endsWith('/orchestrations/profiles') && method === 'POST') {
        const parsed: unknown = JSON.parse(rawBody || '{}');
        const rec = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed : {};
        const model = 'preferredModel' in rec && typeof rec.preferredModel === 'string' ? rec.preferredModel : 'gpt-6.2-sol';
        const effect = 'preferredReasoning' in rec && typeof rec.preferredReasoning === 'string' ? rec.preferredReasoning : 'high';
        return Promise.resolve(jsonResponse({ profile: makeProfileWire('codex', model, effect), created: true }));
      }
      if (url.endsWith('/diagnostics/console/cli')) {
        return Promise.resolve(jsonResponse(makeCliSettingsWire()));
      }
      if (url.includes('/diagnostics/console/discussion/harness')) {
        return Promise.resolve(jsonResponse(makeHarness()));
      }
      if (url.includes('/diagnostics/console/discussions') && method === 'GET' && !url.includes('/stream')) {
        return Promise.resolve(jsonResponse({ sessions: [] }));
      }
      if (url.endsWith('/diagnostics/console/discussion/personas')) {
        return Promise.resolve(jsonResponse({ personas: [] }));
      }
      if (url.endsWith('/diagnostics/console/discussion/verify-citations')) {
        return Promise.resolve(jsonResponse({ items: [] }));
      }
      if (url.endsWith('/diagnostics/console/discussions') && method === 'POST') {
        return Promise.resolve(jsonResponse(makeCompletedDiscussion(HOST_PATH)));
      }
      if (url.endsWith('/diagnostics/console/discussions/disc-dag-handoff-1/stream')) {
        const snap = makeCompletedDiscussion(HOST_PATH);
        return Promise.resolve(
          new Response(
            makeSseStream([
              `event: snapshot\ndata: ${JSON.stringify(snap)}\n\n`,
              `event: done\ndata: ${JSON.stringify({ sessionId: snap.sessionId, revision: snap.revision, status: snap.status })}\n\n`,
            ]),
            { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
          ),
        );
      }
      if (url.endsWith('/diagnostics/console/discussions/disc-dag-handoff-1/plan-handoff/stream')) {
        return Promise.resolve(
          new Response(
            makeSseStream([
              `event: done\ndata: ${JSON.stringify({
                sessionId: 'disc-dag-handoff-1',
                moderatorModel: 'gpt-6.2-sol',
                planTitle: 'DAG 실행 및 스코프 바인딩 계획',
                planPrompt: '1. ensureScope 검증\n2. DagStudioCanvasView 직행',
                recommendedMode: 'dag',
                citedPaths: ['src/renderer/App.tsx'],
                generatedAtMs: 1_795_000_001_000,
              })}\n\n`,
            ]),
            { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
          ),
        );
      }
      if (url.endsWith('/forges/activities/list')) {
        return Promise.resolve(
          jsonResponse({
            forge_api: 1,
            request_id: REQUEST_ID,
            ok: true,
            result: {
              scope: {
                workspace_id: PROJECT_ID,
                workspace_revision: 1,
                locator: FORGE_LOCATOR,
              },
              activities: [],
            },
          }),
        );
      }
      if (url.endsWith(`/diagnostics/console/workspaces/${PROJECT_ID}/swarms/launch`) && method === 'POST') {
        createSwarmCalls.push(url);
        dispatchCalls.push(url);
        const coordId = parseSwarmMemberId('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1');
        return Promise.resolve(
          jsonResponse(
            {
              run: makeSwarmRunWire('SETTLED'),
              mainChannel: {
                channelId: CHANNEL_ID,
                swarmRunId: RUN_ID,
                workspaceId: PROJECT_ID,
                name: 'main',
                purpose: null,
                createdByMemberId: null,
                createdAtMs: 1_795_000_000_000,
              },
              members: [
                {
                  memberId: coordId,
                  swarmRunId: RUN_ID,
                  workspaceId: PROJECT_ID,
                  rosterName: 'coordinator',
                  roleKind: 'COORDINATOR',
                  parentMemberId: null,
                  spawnDepth: 0,
                  workspaceMode: 'INHERIT',
                  worktreePath: '/Users/dev/herterarchy',
                  memberState: 'WAITING',
                  identity: {
                    profileId: PROFILE_ID,
                    participantId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
                    principal: { kind: 'trusted_stdio', id: '' },
                  },
                  committedSeenSeq: 1,
                  inflightTargetSeq: 1,
                  activeSnapshotId: null,
                  attemptEpoch: 1,
                  turnsUsed: 1,
                  pingPongPeerId: null,
                  pingPongStreak: 0,
                  lastOutputCommitOid: null,
                  lastOutputTreeBlake3Hex: null,
                  createdAtMs: 1_795_000_000_000,
                  updatedAtMs: 1_795_000_000_000,
                },
              ],
              driverStatus: 'IDLE',
              replayed: false,
              registeredScope: {
                workspaceId: PROJECT_ID,
                locationId: LOCATION_ID,
                locationRevision: 1,
                workspaceRevision: 1,
                locator: FORGE_LOCATOR,
              },
            },
            201,
          ),
        );
      }
      if (url.endsWith(`/swarms/${RUN_ID}`) && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            run: makeSwarmRunWire('SETTLED'),
            channels: [],
            members: [],
            subscriptions: [],
            pendingDoorbells: [],
            verificationPanel: null,
            verdicts: [],
            driverStatus: 'IDLE',
            terminalDisposition: 'DELIVERED',
          }),
        );
      }
      if (url.endsWith(`/orchestrations/workspaces/${PROJECT_ID}/swarms`) && method === 'POST') {
        createSwarmCalls.push(url);
        return Promise.resolve(
          jsonResponse({
            run: makeSwarmRunWire(),
            mainChannel: {
              channelId: CHANNEL_ID,
              swarmRunId: RUN_ID,
              workspaceId: PROJECT_ID,
              name: 'main',
              purpose: null,
              createdByMemberId: null,
              createdAtMs: 1_795_000_000_000,
            },
          }),
        );
      }
      if (url.endsWith(`/swarms/${RUN_ID}/members`) && method === 'POST') {
        const parsed: unknown = JSON.parse(rawBody || '{}');
        const rec: Record<string, unknown> =
          typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
            ? Object.fromEntries(Object.entries(parsed))
            : {};
        const memberId = parseSwarmMemberId(readStringField(rec, 'memberId') || globalThis.crypto.randomUUID());
        const rosterName = readStringField(rec, 'rosterName') || 'worker-1';
        const roleKind = readStringField(rec, 'roleKind') || 'worker';
        createdMembers.set(memberId, { memberId, rosterName, roleKind });
        return Promise.resolve(
          jsonResponse({
            memberId,
            swarmRunId: RUN_ID,
            workspaceId: PROJECT_ID,
            rosterName,
            roleKind: roleKind === 'coordinator' ? 'COORDINATOR' : roleKind === 'verifier' ? 'VERIFIER' : 'WORKER',
            parentMemberId: null,
            spawnDepth: 0,
            workspaceMode: 'INHERIT',
            worktreePath: null,
            memberState: 'WAITING',
            identity: {
              profileId: PROFILE_ID,
              participantId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
              principal: { kind: 'trusted_stdio', id: '' },
            },
            committedSeenSeq: 0,
            inflightTargetSeq: 1,
            activeSnapshotId: null,
            attemptEpoch: 0,
            turnsUsed: 0,
            pingPongPeerId: null,
            pingPongStreak: 0,
            lastOutputCommitOid: null,
            lastOutputTreeBlake3Hex: null,
            createdAtMs: 1_795_000_000_000,
            updatedAtMs: 1_795_000_000_000,
          }),
        );
      }
      if (url.endsWith(`/swarms/${RUN_ID}/messages`) && method === 'POST') {
        const parsed: unknown = JSON.parse(rawBody || '{}');
        const rec: Record<string, unknown> =
          typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
            ? Object.fromEntries(Object.entries(parsed))
            : {};
        return Promise.resolve(
          jsonResponse({
            message: {
              messageId: parseSwarmMessageId(readStringField(rec, 'messageId') || globalThis.crypto.randomUUID()),
              workspaceId: PROJECT_ID,
              sequence: parseSwarmBoardSeq(1),
              swarmRunId: RUN_ID,
              channelId: CHANNEL_ID,
              channelName: 'main',
              authorMemberId: null,
              authorRosterName: 'operator',
              authorEpoch: null,
              body: readStringField(rec, 'body'),
              submittedAtMs: 1_795_000_000_000,
            },
            wokenMemberIds: Array.from(createdMembers.keys()),
            coalescedDoorbellMemberIds: [],
            replayed: false,
          }),
        );
      }
      if (url.endsWith('/turns/dispatch') && method === 'POST') {
        dispatchCalls.push(url);
        const memberId = url.split('/').at(-3) ?? '';
        const member = createdMembers.get(memberId);
        const parsed: unknown = JSON.parse(rawBody || '{}');
        const rec: Record<string, unknown> =
          typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
            ? Object.fromEntries(Object.entries(parsed))
            : {};
        const snapshotId = readStringField(rec, 'snapshotId') || globalThis.crypto.randomUUID();
        const role = member?.roleKind === 'coordinator' ? 'COORDINATOR' : member?.roleKind === 'verifier' ? 'VERIFIER' : 'WORKER';
        const memberWire = {
          memberId: memberId || globalThis.crypto.randomUUID(),
          swarmRunId: RUN_ID,
          workspaceId: PROJECT_ID,
          rosterName: member?.rosterName ?? 'worker-1',
          roleKind: role,
          parentMemberId: null,
          spawnDepth: 0,
          workspaceMode: 'INHERIT',
          worktreePath: null,
          memberState: 'WAITING',
          identity: {
            profileId: PROFILE_ID,
            participantId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
            principal: { kind: 'trusted_stdio', id: '' },
          },
          committedSeenSeq: 1,
          inflightTargetSeq: 1,
          activeSnapshotId: null,
          attemptEpoch: 2,
          turnsUsed: 1,
          pingPongPeerId: null,
          pingPongStreak: 0,
          lastOutputCommitOid: null,
          lastOutputTreeBlake3Hex: null,
          createdAtMs: 1_795_000_000_000,
          updatedAtMs: 1_795_000_000_000,
        };
        return Promise.resolve(
          jsonResponse({
            wakeupBatch: {
              swarmRunId: RUN_ID,
              member: memberWire,
              snapshotId,
              committedSeenSeq: parseSwarmBoardSeq(0),
              inflightTargetSeq: parseSwarmBoardSeq(1),
              messages: [],
              totalBodyBytes: 0,
            },
            committedSnapshot: {
              snapshotId,
              workspaceId: PROJECT_ID,
              goalId: GOAL_ID,
              dagRevision: 1,
              nodeId: NODE_ID,
              assignmentId: parseAssignmentId(memberWire.memberId),
              attempt: 2,
              activityId: ACTIVITY_ID,
              profileId: PROFILE_ID,
              profileRevision: parseProfileRevision(1),
              resolvedEngine: 'codex',
              resolvedModel: 'gpt-6.2-sol',
              resolvedReasoning: 'high',
              rolePromptDigestHex: null,
              worktreePath: HOST_PATH,
              leaseId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
              leaseRevision: 1,
              leaseExpiresAtMs: Date.now() + 60_000,
              mcpGrant: null,
              permissions: {
                allowWorkspaceWrite: true,
                allowLocalShell: false,
                allowNetwork: false,
              },
              timeouts: {
                startupTimeoutMs: 5_000,
                executionTimeoutMs: 180_000,
                terminationGraceMs: 2_000,
              },
              committedAtMs: Date.now(),
            },
            supervision: {
              status: 'EXITED',
              ledger: {
                snapshotId,
                workspaceId: PROJECT_ID,
                goalId: GOAL_ID,
                dagRevision: 1,
                nodeId: NODE_ID,
                assignmentId: parseAssignmentId(memberWire.memberId),
                attempt: 2,
                state: {
                  status: 'EXITED',
                  ownership: null,
                  exitCode: 0,
                  unknownReason: null,
                  observedAtMs: Date.now(),
                },
                revision: 1,
                updatedAtMs: Date.now(),
              },
              exitCode: 0,
              termination: null,
              unknownReason: null,
            },
            disposition: {
              kind: 'COMPLETED',
              member: memberWire,
              exitCode: 0,
              timedOut: false,
            },
            usedParentSpawnerSlot: false,
          }),
        );
      }
      if (url.endsWith('/diagnostics/console/chat') && method === 'POST') {
        const parsed: unknown = JSON.parse(rawBody || '{}');
        chatPayloads.push(parsed);
        const rec: Record<string, unknown> =
          typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
            ? Object.fromEntries(Object.entries(parsed))
            : {};
        return Promise.resolve(
          jsonResponse({
            thread_id: readStringField(rec, 'thread_id'),
            turn_id: 'turn-hostpath-check',
            reply: 'hostPath 유지 확인',
            model_id: 'claude-sonnet-5-5',
            provider: 'agy',
            effect: 'high',
            fast_mode: false,
            latency_ms: 100,
            created_at_ms: 1_795_000_005_000,
            execution_status: 'completed',
            reasoning_summary: null,
            events: [],
            error_code: null,
            messages: [],
          }),
        );
      }
      if (url.endsWith('/diagnostics/console/notifications')) {
        return Promise.resolve(
          jsonResponse({ redisConnected: false, channel: 'none', retentionDays: 3, items: [] }),
        );
      }
      if (url.includes('/mixed/workspace-skills')) {
        return Promise.resolve(jsonResponse({ workspaceId: PROJECT_ID, skills: [], truncated: false }));
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: gatewayFetch,
    });

    render(
      <App
        client={client}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
        desktopBridge={makeStubBridge()}
        initialCenterView="discussion"
      />,
    );

    const sidebar = screen.getByLabelText('프로젝트와 최근 스레드');
    await waitFor(() => {
      expect(within(sidebar).getByRole('button', { name: 'herterarchy' })).toBeTruthy();
    });
    // Wait for initial background ensure-scope attempt (which simulated 503 so project stays draft)
    await waitFor(() => {
      expect(ensureScopeAttempts).toBe(1);
    });

    const room = await screen.findByRole('region', { name: '모델 토론' });
    await user.type(within(room).getByLabelText('공통 목표'), 'DAG 자동 스코프 검증');
    await user.click(within(room).getByRole('button', { name: '토론 시작' }));
    await within(room).findByRole('region', { name: '토론 결론' });

    await user.click(within(room).getByTestId('discussion-start-planning-button'));
    const planStage = await within(room).findByTestId('discussion-handoff-planning-stage');
    await user.click(within(planStage).getByTestId('discussion-handoff-approve-plan-button'));
    const execStage = await within(room).findByTestId('discussion-handoff-execution-stage');
    expect(
      within(execStage).getByRole('button', { name: 'DAG 모드' }).getAttribute('aria-pressed'),
    ).toBe('true');

    await user.click(within(execStage).getByRole('button', { name: '개발 시작 프롬프트 보내기' }));

    // Immediately transitions directly into DAG 전용 스튜디오 (DagStudioCanvasView) without right-pane overlap
    const dagStudio = await screen.findByTestId('dag-studio-canvas-view');
    expect(dagStudio).toBeTruthy();
    expect(screen.queryByTestId('right-workspace-pane')).toBeNull();

    // Auto-provisioned Console Project scope on demand & dispatched runComposerSwarm without error
    await waitFor(() => {
      expect(ensureScopeAttempts).toBe(2);
      expect(createSwarmCalls).toHaveLength(1);
      expect(dispatchCalls.length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.queryByText('Gateway에 등록된 워크스페이스를 선택하세요.')).toBeNull();
    expect(chatPayloads).toHaveLength(0);

    // Return to conversation and submit a regular console chat turn -> hostPath is STILL retained after hf1:... upgrade!
    await user.click(within(dagStudio).getByRole('button', { name: '대화 스레드로 돌아가기' }));
    await screen.findByTestId('chat-orchestration-card');
    await user.click(screen.getByRole('button', { name: '일반 대화' }));
    const threadComposer = screen.getByPlaceholderText(
      'Heterarchy에게 무엇이든 물어보세요. $ 또는 /로 스킬과 명령을 부릅니다',
    );
    await user.type(threadComposer, '경로 보존 확인');
    const threadSendButton = screen.getAllByRole('button', { name: '보내기' }).at(-1);
    expect(threadSendButton).toBeDefined();
    if (threadSendButton !== undefined) {
      await waitFor(() => {
        expect(threadSendButton.hasAttribute('disabled')).toBe(false);
      });
      await user.click(threadSendButton);
    }
    await waitFor(() => {
      expect(chatPayloads).toHaveLength(1);
    });
    expect(chatPayloads[0]).toMatchObject({ workspace_path: HOST_PATH });
  });

  it('closes DagStudioCanvasView and shows inline error card when on-demand ensureConsoleProjectScope fails with 503', async () => {
    const user = userEvent.setup();
    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const method = init?.method ?? 'GET';
        if (url.endsWith('/healthz')) {
          return Promise.resolve(jsonResponse({ status: 'alive', request_id: 'req-hz' }));
        }
        if (url.endsWith('/diagnostics/console/projects') && method === 'GET') {
          return Promise.resolve(
            jsonResponse({
              projects: [
                {
                  project_id: PROJECT_ID,
                  display_name: 'herterarchy',
                  host_path: HOST_PATH,
                  created_at_ms: 1_795_000_000_000,
                  updated_at_ms: 1_795_000_000_000,
                },
              ],
            }),
          );
        }
        if (url.endsWith(`/diagnostics/console/projects/${PROJECT_ID}/ensure-scope`) && method === 'POST') {
          return Promise.resolve(
            jsonResponse({ code: 'FORGE_UNAVAILABLE', message: 'Forge daemon unreachable on 8797' }, 503),
          );
        }
        if (url.endsWith('/forges/locations/list')) {
          return Promise.resolve(jsonResponse({ forge_api: 1, request_id: REQUEST_ID, ok: true, result: { entries: [] } }));
        }
        if (url.endsWith('/orchestrations/workspaces/scopes')) {
          return Promise.resolve(jsonResponse([]));
        }
        if (url.endsWith('/orchestrations/profiles?limit=64')) {
          return Promise.resolve(jsonResponse([]));
        }
        if (url.endsWith('/diagnostics/console/item-metadata')) {
          return Promise.resolve(jsonResponse({ items: [] }));
        }
        if (url.endsWith('/diagnostics/console/notifications')) {
          return Promise.resolve(
            jsonResponse({ redisConnected: false, channel: 'none', retentionDays: 3, items: [] }),
          );
        }
        if (url.includes('/mixed/workspace-skills')) {
          return Promise.resolve(jsonResponse({ workspaceId: PROJECT_ID, skills: [], truncated: false }));
        }
        return Promise.resolve(jsonResponse({}, 404));
      },
    });

    render(
      <App
        client={client}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
        desktopBridge={makeStubBridge()}
        initialCenterView="empty"
      />,
    );

    const sidebar = screen.getByLabelText('프로젝트와 최근 스레드');
    await waitFor(() => {
      expect(within(sidebar).getByRole('button', { name: 'herterarchy' })).toBeTruthy();
    });

    await user.click(screen.getByRole('button', { name: 'DAG 모드' }));
    await user.type(screen.getByLabelText('프롬프트 입력'), 'DAG 실패 경계 확인');
    await user.click(screen.getByRole('button', { name: '보내기' }));

    expect(await screen.findByText('Forge daemon unreachable on 8797')).toBeTruthy();
    expect(screen.queryByTestId('dag-studio-canvas-view')).toBeNull();
    expect(screen.getByTestId('chat-user-mode-badge').textContent).toContain('OFFLINE / NOT DISPATCHED');
    const statusLabel = screen.getByTestId('cli-execution-status');
    expect(statusLabel.textContent).toBe('DAG 실행 오류');
    expect(statusLabel.textContent).not.toContain('CLI UNAVAILABLE');
  });

  it('attributes failed planned DAG launch errors to the selected Coordinator slot model and labels them DAG 실행 오류 instead of CLI UNAVAILABLE', async () => {
    const user = userEvent.setup();
    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const method = init?.method ?? 'GET';
        if (url.endsWith('/healthz')) {
          return Promise.resolve(jsonResponse({ status: 'alive', request_id: 'req-hz' }));
        }
        if (url.endsWith('/diagnostics/console/projects') && method === 'GET') {
          return Promise.resolve(
            jsonResponse({
              projects: [
                {
                  project_id: PROJECT_ID,
                  display_name: 'herterarchy',
                  host_path: HOST_PATH,
                  created_at_ms: 1_795_000_000_000,
                  updated_at_ms: 1_795_000_000_000,
                },
              ],
            }),
          );
        }
        if (url.endsWith(`/diagnostics/console/projects/${PROJECT_ID}/ensure-scope`) && method === 'POST') {
          return Promise.resolve(
            jsonResponse({ code: 'FORGE_UNAVAILABLE', message: 'Forge daemon unreachable on 8797' }, 503),
          );
        }
        if (url.endsWith('/forges/locations/list')) {
          return Promise.resolve(
            jsonResponse({ forge_api: 1, request_id: REQUEST_ID, ok: true, result: { entries: [] } }),
          );
        }
        if (url.endsWith('/orchestrations/workspaces/scopes')) {
          return Promise.resolve(jsonResponse([]));
        }
        if (url.endsWith('/orchestrations/profiles?limit=64')) {
          return Promise.resolve(jsonResponse([]));
        }
        if (url.endsWith('/diagnostics/console/item-metadata')) {
          return Promise.resolve(jsonResponse({ items: [] }));
        }
        if (url.endsWith('/diagnostics/console/cli')) {
          return Promise.resolve(jsonResponse(makeCliSettingsWire()));
        }
        if (url.includes('/diagnostics/console/discussion/harness')) {
          return Promise.resolve(jsonResponse(makeHarness()));
        }
        if (url.includes('/diagnostics/console/discussions') && method === 'GET' && !url.includes('/stream')) {
          return Promise.resolve(jsonResponse({ sessions: [] }));
        }
        if (url.endsWith('/diagnostics/console/discussion/personas')) {
          return Promise.resolve(jsonResponse({ personas: [] }));
        }
        if (url.endsWith('/diagnostics/console/discussion/verify-citations')) {
          return Promise.resolve(jsonResponse({ items: [] }));
        }
        if (url.endsWith('/diagnostics/console/discussions') && method === 'POST') {
          return Promise.resolve(jsonResponse(makeCompletedDiscussion(HOST_PATH)));
        }
        if (url.endsWith('/diagnostics/console/discussions/disc-dag-handoff-1/stream')) {
          const snap = makeCompletedDiscussion(HOST_PATH);
          return Promise.resolve(
            new Response(
              makeSseStream([
                `event: snapshot\ndata: ${JSON.stringify(snap)}\n\n`,
                `event: done\ndata: ${JSON.stringify({ sessionId: snap.sessionId, revision: snap.revision, status: snap.status })}\n\n`,
              ]),
              { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
            ),
          );
        }
        if (url.endsWith('/diagnostics/console/discussions/disc-dag-handoff-1/plan-handoff/stream')) {
          return Promise.resolve(
            new Response(
              makeSseStream([
                `event: done\ndata: ${JSON.stringify({
                  sessionId: 'disc-dag-handoff-1',
                  moderatorModel: 'gpt-6.2-sol',
                  planTitle: 'Coordinator 귀속 오류 검증 계획',
                  planPrompt: '## 1. 검증\n- Coordinator 모델 귀속 확인',
                  recommendedMode: 'dag',
                  citedPaths: [],
                  generatedAtMs: 1_795_000_002_000,
                })}\n\n`,
              ]),
              { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
            ),
          );
        }
        if (url.endsWith('/diagnostics/console/notifications')) {
          return Promise.resolve(
            jsonResponse({ redisConnected: false, channel: 'none', retentionDays: 3, items: [] }),
          );
        }
        if (url.includes('/mixed/workspace-skills')) {
          return Promise.resolve(jsonResponse({ workspaceId: PROJECT_ID, skills: [], truncated: false }));
        }
        return Promise.resolve(jsonResponse({}, 404));
      },
    });

    render(
      <App
        client={client}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
        desktopBridge={makeStubBridge()}
        initialCenterView="discussion"
      />,
    );

    const sidebar = screen.getByLabelText('프로젝트와 최근 스레드');
    await waitFor(() => {
      expect(within(sidebar).getByRole('button', { name: 'herterarchy' })).toBeTruthy();
    });

    const room = await screen.findByRole('region', { name: '모델 토론' });
    await user.type(within(room).getByLabelText('공통 목표'), 'Coordinator 귀속 확인');
    await user.click(within(room).getByRole('button', { name: '토론 시작' }));
    await within(room).findByRole('region', { name: '토론 결론' });

    await user.click(within(room).getByTestId('discussion-start-planning-button'));
    const planStage = await within(room).findByTestId('discussion-handoff-planning-stage');
    await user.click(within(planStage).getByTestId('discussion-handoff-approve-plan-button'));
    const execStage = await within(room).findByTestId('discussion-handoff-execution-stage');

    // Expand slot details, switch to per-slot assignment if in auto mode, and assign #01 @coordinator to gemini-4-carbon · high.
    await user.click(within(execStage).getByTestId('discussion-handoff-slots-toggle'));
    if (within(execStage).queryByTestId('handoff-dag-coordinator-card') !== null) {
      await user.click(within(execStage).getByTestId('discussion-handoff-auto-select-btn'));
    }
    const slot1ModelSelect = within(execStage).getByLabelText('Slot 1 모델');
    await user.selectOptions(slot1ModelSelect, 'gemini-4-carbon');

    await user.click(within(execStage).getByRole('button', { name: '개발 시작 프롬프트 보내기' }));

    expect(await screen.findByText('Forge daemon unreachable on 8797')).toBeTruthy();
    const assistantBubble = screen.getByTestId('chat-bubble-assistant');
    expect(within(assistantBubble).getByTestId('cli-execution-status').textContent).toBe(
      'DAG 실행 오류',
    );
    expect(assistantBubble.textContent).toContain('gemini-4-carbon · high');
    expect(assistantBubble.textContent).not.toContain('claude-sonnet-5-5');
    expect(assistantBubble.textContent).not.toContain('CLI UNAVAILABLE');
  });
});
