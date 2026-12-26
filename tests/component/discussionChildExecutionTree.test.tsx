import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/App';
import { decodeConsoleItemMetaListResponse } from '../../src/renderer/api/decoders';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import type {
  DiscussionHarnessTemplate,
  DiscussionSessionResponse,
  DiscussionSessionSummary,
} from '../../src/renderer/api/types';
import { RealtimeSyncStore } from '../../src/renderer/stores/realtimeSyncStore';
import { StreamBufferStore } from '../../src/renderer/stores/streamBufferStore';
import {
  parseDagRunId,
  parseDagRunMemberId,
  parseLocationId,
  parseProfileId,
  parseProfileRevision,
  parseRequestId,
  parseScopeRevision,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../src/shared/ids';
import { createStubDesktopBridge } from '../helpers/desktopBridgeStub';
import { rememberSelectedProject } from '../fixtures/consoleProject';

afterEach(() => {
  cleanup();
});

const PROJECT_ID = parseWorkspaceId('fa4d3418-6e8c-4ffe-8a6a-b645a7c20a34');
const LOCATION_ID = parseLocationId('10fa7019-aa41-4e67-a4a0-8095873028c8');
const RUN_ID = parseDagRunId('22222222-2222-4222-8222-222222222222');
const DAG_CHILD_2_RUN_ID = parseDagRunId('66666666-6666-4666-8666-666666666666');
const PROFILE_ID = parseProfileId('55555555-5555-4555-8555-555555555555');
const REQUEST_ID = parseRequestId('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
const HOST_PATH = '/workspace/herterarchy';
const FORGE_LOCATOR = `hf1:${LOCATION_ID}:1:aGVydGVyYXJjaHk`;
const DISCUSSION_ID = 'disc-parent-room-a';
const PLAN_TITLE = '캐시 경계 리팩토링 계획';

function makeHarness(): DiscussionHarnessTemplate {
  return {
    schemaVersion: 1,
    harnessId: 'heterarchy-discussion-arena',
    version: '2.0.0',
    activePresetId: 'standard-debate',
    presets: [
      { id: 'standard-debate', displayName: '표준 3자 심층 토론', description: '기본 3자 심층 토론', defaultMaxRounds: 3 },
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
      { stepIndex: 0, round: 1, role: 'a', opening: true, blindParallel: false, convergenceGate: false, shortLabel: 'A 초안', title: '참가자 A 초안', instruction: '초안 작성' },
      { stepIndex: 1, round: 1, role: 'b', opening: true, blindParallel: false, convergenceGate: false, shortLabel: 'B 검토', title: '참가자 B 검토', instruction: '검토 작성' },
      { stepIndex: 2, round: 2, role: 'moderator', opening: false, blindParallel: false, convergenceGate: true, shortLabel: '결론', title: '중재자 결론', instruction: '최종 결론' },
    ],
    adaptiveRoundSteps: [],
    humanFollowupSteps: [],
    injectedSteeringStep: { role: 'moderator', shortLabel: '스티어링', title: '방향 전환', instruction: '전환' },
  };
}

function makeCompletedDiscussion(
  workspaceId: string | null = PROJECT_ID,
  workspacePath: string | null = HOST_PATH,
): DiscussionSessionResponse {
  const sol = { id: 'gpt-6.2-sol', modelId: 'gpt-6.2-sol', provider: 'codex' as const, effect: 'high' as const, label: 'GPT 6.2 Sol' };
  const carbon = { id: 'gemini-4-carbon', modelId: 'gemini-4-carbon', provider: 'agy' as const, effect: 'high' as const, label: 'Gemini 4 Carbon' };
  return {
    sessionId: DISCUSSION_ID,
    requestId: 'req-disc-parent-a',
    title: 'heterarchy-orchestration 캐시 경계 토론',
    goal: '캐시 경계 리팩토링 설계 합의',
    presetId: 'standard-debate',
    harnessVersion: '2.0.0',
    status: 'completed',
    workspaceId,
    workspaceName: 'herterarchy',
    workspacePath,
    models: { a: sol, moderator: sol, b: carbon },
    personas: { a: null, moderator: null, b: null },
    attachedSkills: [],
    enableWebSearch: true,
    roundCounter: 2,
    maxRounds: 3,
    steps: [
      { stepIndex: 0, round: 1, role: 'a', opening: true, blindParallel: false, convergenceGate: false, isSteering: false, shortLabel: 'A 초안', title: '참가자 A 초안', instruction: '초안 작성', status: 'completed' },
      { stepIndex: 1, round: 2, role: 'moderator', opening: false, blindParallel: false, convergenceGate: true, isSteering: false, shortLabel: '결론', title: '중재자 결론', instruction: '최종 결론', status: 'completed' },
    ],
    activeStep: null,
    activeSteps: [],
    turns: [
      { turnSeq: 1, role: 'a', model: 'gpt-6.2-sol', text: '1단계: `src/renderer/App.tsx`의 캐시 경계를 분리합니다.', reasoningSummary: null, jobId: 'job-a-1', roundIndex: 1, stepLabel: 'A 초안', isSteering: false, events: [], createdAtMs: 1_795_000_000_100 },
      { turnSeq: 2, role: 'moderator', model: 'gpt-6.2-sol', text: '합의 결론: 캐시 경계 리팩토링을 DAG로 실행합니다.', reasoningSummary: null, jobId: 'job-mod-2', roundIndex: 2, stepLabel: '결론', isSteering: false, events: [], createdAtMs: 1_795_000_000_200 },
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

function toDiscussionSummary(session: DiscussionSessionResponse): DiscussionSessionSummary {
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

function sseResponse(events: readonly (readonly [string, unknown])[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const [event, payload] of events) {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`));
      }
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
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
    executionPreference: { cliEngine, preferredModel: modelId, preferredReasoning: effect, capabilities: [], rolePromptDigestHex: null },
  };
}

function makeCliSettingsWire(): unknown {
  const mkTool = (tool: 'codex' | 'agy', displayName: string) => ({
    tool,
    display_name: displayName,
    configured_path: null,
    effective_path: `/usr/bin/${tool}`,
    source: 'path',
    detected_candidates: [`/usr/bin/${tool}`],
    executable_valid: true,
    version: '1.0.0',
    login_state: 'logged_in',
    login_detail: 'authenticated',
    json_stream_mode: 'jsonl',
    notes: [],
  });
  return {
    tools: [mkTool('codex', 'Codex CLI'), mkTool('agy', 'Antigravity CLI')],
    detected_at_ms: 1_795_000_000_000,
  };
}

function makeDagRunWire(
  dagRunId: string = RUN_ID,
  options: { readonly title?: string; readonly state?: string } = {},
): Record<string, unknown> {
  return {
    dagRunId,
    workspaceId: PROJECT_ID,
    title: options.title ?? '# 목표와 출시 범위 데몬 재시작',
    state: options.state ?? 'ACTIVE',
    maxMembers: 3,
    maxSpawnDepth: 0,
    maxTotalTurns: 3,
    totalTurnsUsed: 0,
    requiredVerifierQuorum: 1,
    baselineCommitOid: 'a'.repeat(40),
    baselineTreeBlake3Hex: 'b'.repeat(64),
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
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

function parseJsonRecord(raw: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(raw || '{}');
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
  return Object.fromEntries(Object.entries(parsed));
}

function makeBaseGatewayFallback(url: string, method: string): Response {
  if (url.endsWith('/healthz')) return jsonResponse({ status: 'alive', request_id: 'req-hz' });
  if (url.endsWith('/diagnostics/console/projects') && method === 'GET') {
    return jsonResponse({
      projects: [{
        project_id: PROJECT_ID,
        workspace_id: PROJECT_ID,
        display_name: 'herterarchy',
        host_path: HOST_PATH,
        created_at_ms: 1_795_000_000_000,
        updated_at_ms: 1_795_000_000_000,
      }],
    });
  }
  if (url.endsWith('/forges/locations/list')) {
    return jsonResponse({ forge_api: 1, request_id: REQUEST_ID, ok: true, result: { entries: [] } });
  }
  if (url.endsWith('/orchestrations/workspaces/scopes')) return jsonResponse([]);
  if (url.endsWith('/diagnostics/console/item-metadata')) return jsonResponse({ items: [] });
  if (url.endsWith('/orchestrations/profiles?limit=64')) return jsonResponse([]);
  if (url.endsWith('/diagnostics/console/cli')) return jsonResponse(makeCliSettingsWire());
  if (url.includes('/diagnostics/console/discussion/harness')) return jsonResponse(makeHarness());
  if (url.endsWith('/diagnostics/console/discussions') && method === 'GET') return jsonResponse({ sessions: [] });
  if (url.endsWith('/diagnostics/console/discussion/personas')) return jsonResponse({ personas: [] });
  if (url.endsWith('/diagnostics/console/discussion/verify-citations')) return jsonResponse({ items: [] });
  if (url.endsWith('/forges/activities/list')) {
    return jsonResponse({
      forge_api: 1,
      request_id: REQUEST_ID,
      ok: true,
      result: { scope: { workspace_id: PROJECT_ID, workspace_revision: 1, locator: FORGE_LOCATOR }, activities: [] },
    });
  }
  if (url.endsWith('/forges/dags/current')) {
    return jsonResponse({ forge_api: 1, request_id: REQUEST_ID, ok: true, result: { found: false } });
  }
  if (url.endsWith('/diagnostics/console/notifications')) {
    return jsonResponse({ redisConnected: false, channel: 'none', retentionDays: 3, items: [] });
  }
  if (url.includes('/mixed/workspace-skills')) {
    return jsonResponse({ workspaceId: PROJECT_ID, skills: [], truncated: false });
  }
  return jsonResponse({}, 404);
}

function renderDiscussionApp(fetchImpl: typeof fetch): void {
  const client = new GatewayClient({ baseUrl: 'http://127.0.0.1:7979', fetchImpl });
  rememberSelectedProject(PROJECT_ID);
  render(
    <App
      client={client}
      streamStore={new StreamBufferStore()}
      realtimeStore={new RealtimeSyncStore()}
      desktopBridge={createStubDesktopBridge({ pickedPath: HOST_PATH })}
      initialCenterView="discussion"
    />,
  );
}

function requestUrl(input: RequestInfo | URL): string {
  return typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
}

describe('Discussion -> Child Execution Tree Linkage, Persistence & Click Navigation', () => {
  it('decodes parent_item_id/execution_mode with null fallback and preserves partial-patch omissions on upsert', async () => {
    const decoded = decodeConsoleItemMetaListResponse({
      items: [
        {
          item_kind: 'dag',
          item_id: RUN_ID,
          workspace_id: PROJECT_ID,
          custom_title: PLAN_TITLE,
          is_favorite: false,
          updated_at_ms: 100,
          parent_item_id: DISCUSSION_ID,
          execution_mode: 'dag',
        },
        {
          item_kind: 'thread',
          item_id: 'legacy-thread-1',
          workspace_id: null,
          custom_title: null,
          is_favorite: false,
          updated_at_ms: 50,
        },
      ],
    });

    expect(decoded.items[0]?.parent_item_id).toBe(DISCUSSION_ID);
    expect(decoded.items[0]?.execution_mode).toBe('dag');
    expect(decoded.items[1]?.parent_item_id).toBeNull();
    expect(decoded.items[1]?.execution_mode).toBeNull();

    const capturedBodies: Array<Record<string, unknown>> = [];
    const client = new GatewayClient({
      baseUrl: 'https://gw.test',
      fetchImpl: (_input, init) => {
        capturedBodies.push(parseJsonRecord(typeof init?.body === 'string' ? init.body : '{}'));
        return Promise.resolve(jsonResponse({ items: [] }));
      },
    });

    await client.upsertConsoleItemMetadata({
      itemKind: 'dag',
      itemId: RUN_ID,
      workspaceId: PROJECT_ID,
      customTitle: PLAN_TITLE,
      parent_item_id: DISCUSSION_ID,
      execution_mode: 'dag',
    });
    await client.upsertConsoleItemMetadata({ itemKind: 'dag', itemId: RUN_ID, isFavorite: true });

    expect(capturedBodies[0]).toEqual({
      item_kind: 'dag',
      item_id: RUN_ID,
      workspace_id: PROJECT_ID,
      custom_title: PLAN_TITLE,
      parent_item_id: DISCUSSION_ID,
      execution_mode: 'dag',
    });
    expect(capturedBodies[1]).toEqual({ item_kind: 'dag', item_id: RUN_ID, is_favorite: true });
    expect('parent_item_id' in (capturedBodies[1] ?? {})).toBe(false);
    expect('execution_mode' in (capturedBodies[1] ?? {})).toBe(false);
  });

  it('nests launched DAG execution under Discussion A with clean planTitle, persists metadata, and switches views cleanly on sidebar clicks', async () => {
    const user = userEvent.setup();
    const metadataUpserts: Array<Record<string, unknown>> = [];
    const completedDiscussion = makeCompletedDiscussion(PROJECT_ID, HOST_PATH);
    let currentDagRuns: unknown[] = [];

    const gatewayFetch: typeof fetch = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      const method = init?.method ?? 'GET';
      const rawBody = typeof init?.body === 'string' ? init.body : '';

      if (url.endsWith(`/diagnostics/console/projects/${PROJECT_ID}/ensure-scope`) && method === 'POST') {
        return Promise.resolve(jsonResponse({
          projectId: PROJECT_ID,
          workspaceId: PROJECT_ID,
          displayName: 'herterarchy',
          hostPath: HOST_PATH,
          locationId: LOCATION_ID,
          locationRevision: parseWorkspaceRevision(1),
          workspaceRevision: parseWorkspaceRevision(1),
          locator: FORGE_LOCATOR,
          scopeRevision: parseScopeRevision(1),
          generation: 1,
          active: true,
        }));
      }
      if (url.endsWith('/diagnostics/console/item-metadata') && method === 'POST') {
        const body = parseJsonRecord(rawBody);
        metadataUpserts.push(body);
        return Promise.resolve(jsonResponse({
          items: [{
            item_kind: readStringField(body, 'item_kind') || 'dag',
            item_id: readStringField(body, 'item_id') || RUN_ID,
            workspace_id: PROJECT_ID,
            custom_title: readStringField(body, 'custom_title') || null,
            is_favorite: false,
            updated_at_ms: 1_795_000_001_500,
            parent_item_id: readStringField(body, 'parent_item_id') || null,
            execution_mode: readStringField(body, 'execution_mode') || null,
          }],
        }));
      }
      if (url.endsWith('/orchestrations/profiles?limit=64')) {
        return Promise.resolve(jsonResponse([
          makeProfileWire('codex', 'gpt-6.2-sol', 'high'),
          makeProfileWire('agy', 'claude-sonnet-5-5', 'high'),
        ]));
      }
      if (url.endsWith('/orchestrations/profiles') && method === 'POST') {
        const rec = parseJsonRecord(rawBody);
        return Promise.resolve(jsonResponse({
          profile: makeProfileWire('codex', readStringField(rec, 'preferredModel') || 'gpt-6.2-sol', readStringField(rec, 'preferredReasoning') || 'high'),
          created: true,
        }));
      }
      if (url.endsWith(`/diagnostics/console/discussions/${DISCUSSION_ID}`) && method === 'GET') {
        return Promise.resolve(jsonResponse(completedDiscussion));
      }
      if (url.endsWith('/diagnostics/console/discussions') && method === 'POST') {
        return Promise.resolve(jsonResponse(completedDiscussion));
      }
      if (url.endsWith(`/diagnostics/console/discussions/${DISCUSSION_ID}/stream`)) {
        return Promise.resolve(sseResponse([
          ['snapshot', completedDiscussion],
          ['done', { sessionId: completedDiscussion.sessionId, revision: completedDiscussion.revision, status: completedDiscussion.status }],
        ]));
      }
      if (url.endsWith(`/diagnostics/console/discussions/${DISCUSSION_ID}/plan-handoff/stream`)) {
        return Promise.resolve(sseResponse([[
          'done',
          {
            sessionId: DISCUSSION_ID,
            moderatorModel: 'gpt-6.2-sol',
            planTitle: PLAN_TITLE,
            planPrompt: '# 목표와 출시 범위\n1. 캐시 경계 분리\n2. 검증 실행',
            recommendedMode: 'dag',
            citedPaths: ['src/renderer/App.tsx'],
            generatedAtMs: 1_795_000_001_000,
          },
        ]]));
      }
      if (url.includes(`/orchestrations/workspaces/${PROJECT_ID}/dag-runs?`)) {
        return Promise.resolve(jsonResponse({ runs: currentDagRuns }));
      }
      if (url.endsWith(`/diagnostics/console/workspaces/${PROJECT_ID}/dag-runs/launch`) && method === 'POST') {
        const wireRun = makeDagRunWire(RUN_ID, { state: 'SETTLED' });
        currentDagRuns = [wireRun];
        return Promise.resolve(jsonResponse({
          run: wireRun,
          members: [{
            memberId: parseDagRunMemberId('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'),
            dagRunId: RUN_ID,
            workspaceId: PROJECT_ID,
            rosterName: 'coordinator',
            roleKind: 'COORDINATOR',
            parentMemberId: null,
            spawnDepth: 0,
            workspaceMode: 'INHERIT',
            worktreePath: '/Users/dev/herterarchy',
            memberState: 'WAITING',
            identity: { profileId: PROFILE_ID, participantId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', principal: { kind: 'trusted_stdio', id: '' } },
            committedSeenSeq: 1,
            inflightTargetSeq: 1,
            activeSnapshotId: null,
            attemptEpoch: 1,
            turnsUsed: 1,
            lastOutputCommitOid: null,
            lastOutputTreeBlake3Hex: null,
            createdAtMs: 1_795_000_000_000,
            updatedAtMs: 1_795_000_000_000,
          }],
          driverStatus: 'IDLE',
          replayed: false,
          registeredScope: { workspaceId: PROJECT_ID, locationId: LOCATION_ID, locationRevision: 1, workspaceRevision: 1, locator: FORGE_LOCATOR },
        }, 201));
      }
      if (url.includes(`/dag-runs/${RUN_ID}/events`) && method === 'GET') {
        return Promise.resolve(jsonResponse({ events: [], nextAfterSeq: null, hasMore: false }));
      }
      if (url.endsWith(`/dag-runs/${RUN_ID}`) && method === 'GET') {
        return Promise.resolve(jsonResponse({
          run: currentDagRuns[0] ?? makeDagRunWire(RUN_ID),
          members: [],
          acceptanceCriteria: [],
          verificationPanel: null,
          verdicts: [],
          driverStatus: 'IDLE',
          terminalDisposition: 'DELIVERED',
        }));
      }
      return Promise.resolve(makeBaseGatewayFallback(url, method));
    });

    renderDiscussionApp(gatewayFetch);

    const sidebar = screen.getByLabelText('프로젝트와 최근 스레드');
    await waitFor(() => {
      expect(within(sidebar).getByTestId<HTMLSelectElement>('project-switcher').value).toBe(PROJECT_ID);
    });

    const room = await screen.findByRole('region', { name: '모델 토론' });
    await user.type(within(room).getByLabelText('공통 목표'), '캐시 경계 리팩토링 설계');
    await user.click(within(room).getByRole('button', { name: '토론 시작' }));
    await within(room).findByRole('region', { name: '토론 결론' });

    const parentRow = await within(sidebar).findByTestId(`sidebar-project-thread-${DISCUSSION_ID}`);
    expect(parentRow.getAttribute('data-thread-branch')).toBe('false');

    await user.click(within(room).getByTestId('discussion-start-planning-button'));
    const planStage = await within(room).findByTestId('discussion-handoff-planning-stage');
    await user.click(within(planStage).getByTestId('discussion-handoff-approve-plan-button'));
    const execStage = await within(room).findByTestId('discussion-handoff-execution-stage');
    await user.click(within(execStage).getByRole('button', { name: '개발 시작 프롬프트 보내기' }));

    expect(await screen.findByTestId('dag-studio-canvas-view')).toBeTruthy();

    await waitFor(() => {
      expect(sidebar.querySelectorAll(`[data-parent-thread-id="${DISCUSSION_ID}"][data-thread-branch="true"]`)).toHaveLength(1);
    });
    const childRow = sidebar.querySelector(`[data-parent-thread-id="${DISCUSSION_ID}"][data-thread-branch="true"]`);
    expect(childRow instanceof HTMLElement).toBe(true);
    if (childRow instanceof HTMLElement) {
      expect(childRow.textContent).toContain(PLAN_TITLE);
      expect(childRow.textContent).toContain('DAG');
      expect(childRow.textContent).not.toContain('Branch ');
      expect(childRow.textContent).not.toContain('# 목표와 출시 범위');
      expect(childRow.previousElementSibling).toBe(parentRow);
    }

    await waitFor(() => {
      expect(
        metadataUpserts.some(
          (payload) =>
            payload.item_kind === 'dag' &&
            payload.item_id === RUN_ID &&
            payload.parent_item_id === DISCUSSION_ID &&
            payload.execution_mode === 'dag' &&
            payload.custom_title === PLAN_TITLE,
        ),
      ).toBe(true);
    });

    await user.click(within(parentRow).getByRole('button', { name: /캐시 경계 리팩토링/ }));
    await waitFor(() => {
      expect(screen.queryByTestId('dag-studio-canvas-view')).toBeNull();
      expect(screen.getByTestId('discussion-stage-container').hidden).toBe(false);
    });
    expect(screen.getByTestId('discussion-arena-view')).toBeTruthy();

    if (childRow instanceof HTMLElement) {
      await user.click(within(childRow).getByRole('button', { name: new RegExp(PLAN_TITLE) }));
    }
    expect(await screen.findByTestId('dag-studio-canvas-view')).toBeTruthy();
    expect(screen.getByTestId('discussion-stage-container').hidden).toBe(true);
  });

  it('durably restores multiple nested child DAG execution rooms under Discussion A on fresh mount', async () => {
    const user = userEvent.setup();
    const persistedDiscussion = makeCompletedDiscussion(null, HOST_PATH);
    const metadataItems = [
      { item_kind: 'dag', item_id: RUN_ID, workspace_id: PROJECT_ID, custom_title: PLAN_TITLE, is_favorite: false, updated_at_ms: 1_795_000_002_000, parent_item_id: DISCUSSION_ID, execution_mode: 'dag' },
      { item_kind: 'dag', item_id: DAG_CHILD_2_RUN_ID, workspace_id: PROJECT_ID, custom_title: '2차 병렬 검증 방', is_favorite: false, updated_at_ms: 1_795_000_001_000, parent_item_id: DISCUSSION_ID, execution_mode: 'dag' },
    ];
    const upsertedPatches: Array<Record<string, unknown>> = [];

    const reloadFetch: typeof fetch = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      const method = init?.method ?? 'GET';
      const rawBody = typeof init?.body === 'string' ? init.body : '';

      if (url.endsWith('/orchestrations/workspaces/scopes')) {
        return Promise.resolve(jsonResponse([{
          workspaceId: PROJECT_ID,
          locationId: LOCATION_ID,
          locationRevision: 1,
          workspaceRevision: 1,
          locator: FORGE_LOCATOR,
          active: true,
          revision: 1,
          generation: 1,
          updatedAtMs: 1_795_000_000_000,
          replayed: false,
        }]));
      }
      if (url.endsWith('/diagnostics/console/item-metadata') && method === 'GET') {
        return Promise.resolve(jsonResponse({ items: metadataItems }));
      }
      if (url.endsWith('/diagnostics/console/item-metadata') && method === 'POST') {
        upsertedPatches.push(parseJsonRecord(rawBody));
        return Promise.resolve(jsonResponse({ items: metadataItems }));
      }
      if (url.endsWith('/diagnostics/console/discussions') && method === 'GET') {
        return Promise.resolve(jsonResponse({ sessions: [toDiscussionSummary(persistedDiscussion)] }));
      }
      if (url.endsWith(`/diagnostics/console/discussions/${DISCUSSION_ID}`) && method === 'GET') {
        return Promise.resolve(jsonResponse(persistedDiscussion));
      }
      if (url.includes(`/orchestrations/workspaces/${PROJECT_ID}/dag-runs?`)) {
        return Promise.resolve(jsonResponse({
          runs: [makeDagRunWire(RUN_ID), makeDagRunWire(DAG_CHILD_2_RUN_ID, { title: 'raw prompt title' })],
        }));
      }
      if (url.includes(`/dag-runs/${RUN_ID}/events`) || url.includes(`/dag-runs/${DAG_CHILD_2_RUN_ID}/events`)) {
        return Promise.resolve(jsonResponse({ events: [], nextAfterSeq: null, hasMore: false }));
      }
      if (url.includes(`/dag-runs/${RUN_ID}`) || url.includes(`/dag-runs/${DAG_CHILD_2_RUN_ID}`)) {
        const targetId = url.includes(RUN_ID) ? RUN_ID : DAG_CHILD_2_RUN_ID;
        return Promise.resolve(jsonResponse({
          run: makeDagRunWire(targetId),
          members: [],
          acceptanceCriteria: [],
          verificationPanel: null,
          verdicts: [],
        }));
      }
      return Promise.resolve(makeBaseGatewayFallback(url, method));
    });

    renderDiscussionApp(reloadFetch);

    const sidebar = screen.getByLabelText('프로젝트와 최근 스레드');
    const parentRow = await within(sidebar).findByTestId(`sidebar-project-thread-${DISCUSSION_ID}`);
    const dagChildRow = await within(sidebar).findByTestId(`sidebar-project-thread-exec-${RUN_ID}`);
    const dagChild2Row = await within(sidebar).findByTestId(`sidebar-project-thread-exec-${DAG_CHILD_2_RUN_ID}`);

    expect(within(sidebar).queryByTestId(`sidebar-project-thread-conv-${PROJECT_ID}`)).toBeNull();
    expect(dagChildRow.getAttribute('data-parent-thread-id')).toBe(DISCUSSION_ID);
    expect(dagChildRow.getAttribute('data-thread-branch')).toBe('true');
    expect(dagChildRow.textContent).toContain(PLAN_TITLE);
    expect(within(dagChildRow).getByTestId(`thread-execution-badge-exec-${RUN_ID}`).textContent).toBe('DAG');
    expect(dagChildRow.previousElementSibling).toBe(parentRow);

    expect(dagChild2Row.getAttribute('data-parent-thread-id')).toBe(DISCUSSION_ID);
    expect(dagChild2Row.getAttribute('data-thread-branch')).toBe('true');
    expect(dagChild2Row.textContent).toContain('2차 병렬 검증 방');
    expect(within(dagChild2Row).getByTestId(`thread-execution-badge-exec-${DAG_CHILD_2_RUN_ID}`).textContent).toBe('DAG');
    expect(dagChild2Row.previousElementSibling).toBe(dagChildRow);

    await user.click(within(dagChildRow).getByRole('button', { name: new RegExp(PLAN_TITLE) }));
    expect(await screen.findByTestId('dag-studio-canvas-view')).toBeTruthy();

    await user.click(within(dagChild2Row).getByRole('button', { name: /2차 병렬 검증 방/ }));
    expect(await screen.findByTestId('dag-studio-canvas-view')).toBeTruthy();

    await user.click(within(parentRow).getByRole('button', { name: /heterarchy-orchestration 캐시 경계 토론/ }));
    await waitFor(() => {
      expect(screen.queryByTestId('dag-studio-canvas-view')).toBeNull();
      expect(screen.getByTestId('discussion-arena-view')).toBeTruthy();
    });

    await user.click(within(dagChildRow).getByTestId(`favorite-project-thread-exec-${RUN_ID}`));
    await waitFor(() => {
      expect(
        upsertedPatches.some(
          (patch) =>
            patch.item_kind === 'dag' &&
            patch.item_id === RUN_ID &&
            patch.is_favorite === true &&
            patch.parent_item_id === DISCUSSION_ID &&
            patch.execution_mode === 'dag',
        ),
      ).toBe(true);
    });
  });

  it('derives clean child title when planTitle is blank and opens inline error thread when pre-dispatch fails', async () => {
    const user = userEvent.setup();
    const completedDiscussion = makeCompletedDiscussion(PROJECT_ID, HOST_PATH);
    const failFetch: typeof fetch = vi.fn<typeof fetch>((input, init) => {
      const url = requestUrl(input);
      const method = init?.method ?? 'GET';
      if (url.endsWith(`/diagnostics/console/projects/${PROJECT_ID}/ensure-scope`) && method === 'POST') {
        return Promise.resolve(jsonResponse({ code: 'FORGE_UNAVAILABLE', message: 'Forge daemon unreachable' }, 503));
      }
      if (url.endsWith('/orchestrations/profiles?limit=64')) {
        return Promise.resolve(jsonResponse([makeProfileWire('codex', 'gpt-6.2-sol', 'high')]));
      }
      if (url.endsWith('/diagnostics/console/discussions') && method === 'POST') {
        return Promise.resolve(jsonResponse(completedDiscussion));
      }
      if (url.endsWith(`/diagnostics/console/discussions/${DISCUSSION_ID}/stream`)) {
        return Promise.resolve(sseResponse([
          ['snapshot', completedDiscussion],
          ['done', { sessionId: completedDiscussion.sessionId, revision: completedDiscussion.revision, status: completedDiscussion.status }],
        ]));
      }
      if (url.endsWith(`/diagnostics/console/discussions/${DISCUSSION_ID}/plan-handoff/stream`)) {
        return Promise.resolve(sseResponse([[
          'done',
          {
            sessionId: DISCUSSION_ID,
            moderatorModel: 'gpt-6.2-sol',
            planTitle: '   ',
            planPrompt: '# 목표와 출시 범위 데몬 재시작 및 캐시 무효화\n1. 세부 구현',
            recommendedMode: 'dag',
            citedPaths: [],
            generatedAtMs: 1_795_000_001_000,
          },
        ]]));
      }
      return Promise.resolve(makeBaseGatewayFallback(url, method));
    });

    renderDiscussionApp(failFetch);

    const sidebar = screen.getByLabelText('프로젝트와 최근 스레드');
    await waitFor(() => {
      expect(within(sidebar).getByTestId<HTMLSelectElement>('project-switcher').value).toBe(PROJECT_ID);
    });

    const room = await screen.findByRole('region', { name: '모델 토론' });
    await user.type(within(room).getByLabelText('공통 목표'), '사전 실패 테스트');
    await user.click(within(room).getByRole('button', { name: '토론 시작' }));
    await within(room).findByRole('region', { name: '토론 결론' });

    await user.click(within(room).getByTestId('discussion-start-planning-button'));
    const planStage = await within(room).findByTestId('discussion-handoff-planning-stage');
    await user.click(within(planStage).getByTestId('discussion-handoff-approve-plan-button'));
    const execStage = await within(room).findByTestId('discussion-handoff-execution-stage');
    await user.click(within(execStage).getByRole('button', { name: '개발 시작 프롬프트 보내기' }));

    expect(await screen.findByText('Forge daemon unreachable')).toBeTruthy();
    expect(screen.queryByTestId('dag-studio-canvas-view')).toBeNull();

    const childRow = sidebar.querySelector(`[data-parent-thread-id="${DISCUSSION_ID}"][data-thread-branch="true"]`);
    expect(childRow instanceof HTMLElement).toBe(true);
    if (childRow instanceof HTMLElement) {
      expect(childRow.textContent).toContain('목표와 출시 범위 데몬 재시작 및 캐시 무효화');
      expect(childRow.textContent).not.toContain('# ');

      const parentRow = within(sidebar).getByTestId(`sidebar-project-thread-${DISCUSSION_ID}`);
      await user.click(within(parentRow).getByRole('button', { name: /사전 실패 테스트|캐시 경계/ }));
      expect(await screen.findByTestId('discussion-arena-view')).toBeTruthy();

      await user.click(within(childRow).getByRole('button', { name: /목표와 출시 범위 데몬 재시작 및 캐시 무효화/ }));
      expect(await screen.findByText('Forge daemon unreachable')).toBeTruthy();
      expect(screen.queryByTestId('dag-studio-canvas-view')).toBeNull();
    }
  });
});
