import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/App';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { runComposerDag } from '../../src/renderer/api/runComposerDag';
import type { ForgeWorkspaceScope, RegisteredWorkspaceScope } from '../../src/renderer/api/types';
import { RealtimeSyncStore } from '../../src/renderer/stores/realtimeSyncStore';
import { StreamBufferStore } from '../../src/renderer/stores/streamBufferStore';
import {
  parseDagRunEventId,
  parseDagRunEventSeq,
  parseDagRunId,
  parseDagRunMemberId,
  parseLocationId,
  parseLocationRevision,
  parseProfileId,
  parseProfileRevision,
  parseRequestId,
  parseScopeRevision,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../src/shared/ids';
import { createStubDesktopBridge } from '../helpers/desktopBridgeStub';
import { rememberSelectedProject } from '../fixtures/consoleProject';

const PROJECT_ID = parseWorkspaceId('fa4d3418-6e8c-4ffe-8a6a-b645a7c20a34');
const LOCATION_ID = parseLocationId('10fa7019-aa41-4e67-a4a0-8095873028c8');
const RUN_ID = parseDagRunId('22222222-2222-4222-8222-222222222222');
const PROFILE_ID = parseProfileId('55555555-5555-4555-8555-555555555555');
const REQUEST_ID = parseRequestId('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
const HOST_PATH = '/workspace/herterarchy';
const FORGE_LOCATOR = `hf1:${LOCATION_ID}:1:aGVydGVyYXJjaHk`;

interface Deferred<T = void> {
  readonly promise: Promise<T>;
  resolve: (value: T) => void;
}

function createDeferred<T = void>(): Deferred<T> {
  let resolveFn: ((value: T) => void) | undefined;
  const promise = new Promise<T>((resolve) => {
    resolveFn = resolve;
  });
  return { promise, resolve: (value: T) => resolveFn?.(value) };
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeSnapshotSseResponse(snapshotId: string, text: string): Response {
  const byteLen = new TextEncoder().encode(text).byteLength;
  const chunks = [
    `event: snapshot_prefix\ndata: ${JSON.stringify({ snapshotId, workspaceId: PROJECT_ID, offset: byteLen, text, status: 'EXITED' })}\n\n`,
    `event: completed\ndata: ${JSON.stringify({ snapshotId, totalBytes: byteLen, status: 'EXITED', exitCode: 0 })}\n\n`,
  ];
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

function parseJsonRecord(rawBody: string): Readonly<Record<string, unknown>> {
  const parsed: unknown = JSON.parse(rawBody || '{}');
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
  return Object.fromEntries(Object.entries(parsed));
}

function readStr(rec: Readonly<Record<string, unknown>>, key: string): string {
  const val = rec[key];
  return typeof val === 'string' ? val : '';
}

function makeProfileWire(
  cliEngine: 'codex' | 'agy',
  modelId: string,
  effect: string,
  profileId = PROFILE_ID,
): unknown {
  return {
    profileId,
    requestId: REQUEST_ID,
    stableName: `composer-${cliEngine}-${modelId}`,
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
  const makeTool = (tool: 'codex' | 'agy', displayName: string) => ({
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
    tools: [makeTool('codex', 'Codex CLI'), makeTool('agy', 'Antigravity CLI')],
    detected_at_ms: 1_795_000_000_000,
  };
}

function makeRunWire(overrides: {
  readonly dagRunId?: string;
  readonly title: string;
  readonly state: 'ACTIVE' | 'SETTLED' | 'ABORTED';
  readonly maxMembers?: number;
  readonly maxTotalTurns?: number;
  readonly totalTurnsUsed?: number;
  readonly revision?: number;
  readonly createdAtMs?: number;
  readonly updatedAtMs?: number;
}): Record<string, unknown> {
  return {
    dagRunId: overrides.dagRunId ?? RUN_ID,
    workspaceId: PROJECT_ID,
    title: overrides.title,
    state: overrides.state,
    maxMembers: overrides.maxMembers ?? 4,
    maxSpawnDepth: 0,
    maxTotalTurns: overrides.maxTotalTurns ?? 4,
    totalTurnsUsed: overrides.totalTurnsUsed ?? 0,
    requiredVerifierQuorum: 1,
    baselineCommitOid: 'a'.repeat(40),
    baselineTreeBlake3Hex: 'b'.repeat(64),
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    settlementRequestId: null,
    revision: overrides.revision ?? 1,
    createdAtMs: overrides.createdAtMs ?? 1_795_000_000_000,
    updatedAtMs: overrides.updatedAtMs ?? 1_795_000_000_000,
    replayed: false,
  };
}

function makeMemberWire(params: {
  readonly dagRunId?: string | undefined;
  readonly memberId: string;
  readonly rosterName: string;
  readonly roleKind: 'COORDINATOR' | 'WORKER' | 'VERIFIER';
  readonly profileId: string;
  readonly memberState: 'WAITING' | 'WORKING' | 'KILLED' | 'WAKE_QUEUED';
  readonly activeSnapshotId?: string | null | undefined;
  readonly latestSnapshotId?: string | null | undefined;
  readonly attemptEpoch?: number | undefined;
  readonly turnsUsed?: number | undefined;
  readonly executionPreference?: unknown;
}): Record<string, unknown> {
  const attemptEpoch = params.attemptEpoch ?? 0;
  const turnsUsed = params.turnsUsed ?? 0;
  return {
    memberId: params.memberId,
    dagRunId: params.dagRunId ?? RUN_ID,
    workspaceId: PROJECT_ID,
    rosterName: params.rosterName,
    roleKind: params.roleKind,
    parentMemberId: null,
    spawnDepth: 0,
    workspaceMode: params.roleKind === 'WORKER' ? 'SHARE' : 'INHERIT',
    worktreePath: null,
    memberState: params.memberState,
    identity: {
      profileId: params.profileId,
      participantId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      principal: { kind: 'trusted_stdio', id: '' },
    },
    ...(params.executionPreference !== undefined ? { executionPreference: params.executionPreference } : {}),
    committedSeenSeq: turnsUsed > 0 ? 1 : 0,
    inflightTargetSeq: 1,
    activeSnapshotId: params.activeSnapshotId ?? null,
    ...(params.latestSnapshotId !== undefined
      ? {
          latestSnapshotId: params.latestSnapshotId,
          latestSnapshotAttempt: params.latestSnapshotId !== null ? Math.max(1, attemptEpoch) : null,
        }
      : {}),
    attemptEpoch,
    turnsUsed,
    lastOutputCommitOid: null,
    lastOutputTreeBlake3Hex: null,
    createdAtMs: 1_795_000_000_000,
    updatedAtMs: 1_795_000_000_000,
  };
}

function makeLaunchEnvelope(
  run: Record<string, unknown>,
  members: readonly unknown[],
  driverStatus: 'RUNNING' | 'IDLE',
): Response {
  return jsonResponse(
    {
      run,
      members,
      driverStatus,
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
  );
}

function makeBoardEvent(dagRunId: string, body: string): unknown {
  return {
    eventId: parseDagRunEventId('77777777-1111-4777-8777-777777777777'),
    workspaceId: PROJECT_ID,
    dagRunId,
    seq: parseDagRunEventSeq(1),
    authorKind: 'SYSTEM',
    authorMemberId: null,
    authorName: 'operator',
    authorEpoch: null,
    body,
    createdAtMs: 1_795_490_446_200,
  };
}

function makeDiscussionSessionWire(
  sessionId: string,
  goal: string,
  includeModels = false,
): Record<string, unknown> {
  return {
    sessionId,
    title: includeModels ? '부모 토론방' : goal,
    goal,
    presetId: includeModels ? 'standard-debate' : 'architecture',
    status: 'completed',
    workspaceId: PROJECT_ID,
    workspaceName: 'herterarchy',
    workspacePath: HOST_PATH,
    models: includeModels
      ? {
          a: { id: 'gpt-6.2-sol', modelId: 'gpt-6.2-sol', provider: 'codex', effect: 'high', label: 'GPT 6.2 Sol' },
          moderator: { id: 'gpt-6.2-sol', modelId: 'gpt-6.2-sol', provider: 'codex', effect: 'high', label: 'GPT 6.2 Sol' },
          b: { id: 'gemini-4-carbon', modelId: 'gemini-4-carbon', provider: 'agy', effect: 'high', label: 'Gemini 4 Carbon' },
        }
      : {},
    attachedSkills: [],
    enableWebSearch: false,
    steps: [],
    turns: [],
    currentStepIndex: null,
    roundCounter: 2,
    maxRounds: 3,
    turnCount: 2,
    unavailableMessage: null,
    stoppedByUser: false,
    favorite: false,
    revision: 2,
    startedAtMs: 1_795_000_000_000,
    stepStartedAtMs: null,
    createdAtMs: 1_795_000_000_000,
    updatedAtMs: 1_795_000_001_000,
  };
}

function makeBaseGatewayFallback(
  url: string,
  method: string,
  options: {
    readonly registeredScope?: boolean;
    readonly discussions?: readonly Record<string, unknown>[];
    readonly itemMetadata?: readonly Record<string, unknown>[];
    readonly profiles?: readonly unknown[];
  } = {},
): Response {
  if (url.endsWith('/healthz')) return jsonResponse({ status: 'alive', request_id: 'req-hz' });
  if (url.endsWith('/diagnostics/console/projects') && method === 'GET') {
    return jsonResponse({
      projects: [
        {
          project_id: PROJECT_ID,
          workspace_id: PROJECT_ID,
          display_name: 'herterarchy',
          host_path: HOST_PATH,
          created_at_ms: 1_795_000_000_000,
          updated_at_ms: 1_795_000_000_000,
        },
      ],
    });
  }
  if (url.endsWith(`/diagnostics/console/projects/${PROJECT_ID}/ensure-scope`)) {
    return jsonResponse({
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
    });
  }
  if (url.endsWith('/forges/locations/list')) {
    return jsonResponse({ forge_api: 1, request_id: REQUEST_ID, ok: true, result: { entries: [] } });
  }
  if (url.endsWith('/forges/activities/list')) {
    return jsonResponse({
      forge_api: 1,
      request_id: REQUEST_ID,
      ok: true,
      result: {
        scope: { workspace_id: PROJECT_ID, workspace_revision: 1, locator: FORGE_LOCATOR },
        activities: [],
      },
    });
  }
  if (url.endsWith('/forges/dags/current')) {
    return jsonResponse({ forge_api: 1, request_id: REQUEST_ID, ok: true, result: { found: false } });
  }
  if (url.endsWith('/orchestrations/workspaces/scopes')) {
    return jsonResponse(
      options.registeredScope === true
        ? [
            {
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
            },
          ]
        : [],
    );
  }
  if (url.endsWith('/diagnostics/console/cli')) return jsonResponse(makeCliSettingsWire());
  if (url.endsWith('/diagnostics/console/discussion/personas')) return jsonResponse({ personas: [] });
  if (url.endsWith('/diagnostics/console/discussions') && method === 'GET') {
    return jsonResponse({ sessions: options.discussions ?? [] });
  }
  if (url.endsWith('/diagnostics/console/item-metadata') && method === 'GET') {
    return jsonResponse({ items: options.itemMetadata ?? [] });
  }
  if (url.endsWith('/orchestrations/profiles?limit=64') && method === 'GET') {
    return jsonResponse(options.profiles ?? []);
  }
  if (url.endsWith('/diagnostics/console/notifications')) {
    return jsonResponse({ redisConnected: false, channel: 'none', retentionDays: 3, items: [] });
  }
  if (url.includes('/mixed/workspace-skills')) {
    return jsonResponse({ workspaceId: PROJECT_ID, skills: [], truncated: false });
  }
  return jsonResponse({}, 404);
}

function renderTestApp(fetchImpl: typeof fetch) {
  rememberSelectedProject(PROJECT_ID);
  return render(
    <App
      client={new GatewayClient({ baseUrl: 'http://127.0.0.1:7979', fetchImpl })}
      streamStore={new StreamBufferStore()}
      realtimeStore={new RealtimeSyncStore()}
      desktopBridge={createStubDesktopBridge({ pickedPath: HOST_PATH })}
      initialCenterView="empty"
    />,
  );
}

describe('3-Wave DAG live execution, absolute worktree path, and Studio projection', () => {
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
    cleanup();
  });

  it('sends absolute workspaceHostPath instead of relative_root, enforces sequential 3-Wave dispatch, and stops downstream waves when Wave 1 returns 400 INVALID_INPUT', async () => {
    const scope: ForgeWorkspaceScope = {
      workspace_id: PROJECT_ID,
      workspace_revision: parseWorkspaceRevision(1),
      locator: {
        location_id: LOCATION_ID,
        expected_revision: parseLocationRevision(1),
        relative_root: 'herterarchy',
      },
    };
    const registeredScope: RegisteredWorkspaceScope = {
      workspaceId: PROJECT_ID,
      locationId: LOCATION_ID,
      locationRevision: parseLocationRevision(1),
      workspaceRevision: parseWorkspaceRevision(1),
      locator: FORGE_LOCATOR,
      active: true,
      revision: parseScopeRevision(1),
      generation: 1,
      updatedAtMs: 1_795_000_000_000,
      replayed: false,
    };

    const recordedWorktreePaths: string[] = [];
    const dispatchOrder: string[] = [];
    const members: Array<{
      readonly memberId: string;
      readonly rosterName: string;
      readonly roleKind: 'COORDINATOR' | 'WORKER' | 'VERIFIER';
    }> = [];
    const wave1Gate = createDeferred();
    let rejectWave1With400 = false;

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const method = init?.method ?? 'GET';
        const rawBody = typeof init?.body === 'string' ? init.body : '';

        if (url.endsWith(`/diagnostics/console/workspaces/${PROJECT_ID}/dag-runs/launch`) && method === 'POST') {
          recordedWorktreePaths.push(readStr(parseJsonRecord(rawBody), 'workspaceHostPath'));
          if (rejectWave1With400) {
            return Promise.resolve(jsonResponse({ code: 'INVALID_INPUT', message: 'worktreePath must be absolute' }, 400));
          }
          members.splice(
            0,
            members.length,
            { memberId: parseDagRunMemberId('11111111-1111-4111-8111-111111111101'), rosterName: 'coordinator', roleKind: 'COORDINATOR' },
            { memberId: parseDagRunMemberId('11111111-1111-4111-8111-111111111102'), rosterName: 'worker-1', roleKind: 'WORKER' },
            { memberId: parseDagRunMemberId('11111111-1111-4111-8111-111111111103'), rosterName: 'worker-2', roleKind: 'WORKER' },
            { memberId: parseDagRunMemberId('11111111-1111-4111-8111-111111111104'), rosterName: 'verifier-1', roleKind: 'VERIFIER' },
          );
          dispatchOrder.push('coordinator');
          return Promise.resolve(
            makeLaunchEnvelope(
              makeRunWire({ title: '3-Wave DAG test', state: 'ACTIVE' }),
              members.map((m) =>
                makeMemberWire({
                  ...m,
                  profileId: PROFILE_ID,
                  memberState: m.roleKind === 'COORDINATOR' ? 'WORKING' : 'WAITING',
                  activeSnapshotId: m.roleKind === 'COORDINATOR' ? '77777777-7777-4777-8777-777777777701' : null,
                  attemptEpoch: m.roleKind === 'COORDINATOR' ? 1 : 0,
                  turnsUsed: 0,
                }),
              ),
              'RUNNING',
            ),
          );
        }
        if (url.endsWith(`/dag-runs/${RUN_ID}`) && method === 'GET') {
          return wave1Gate.promise.then(() => {
            dispatchOrder.push('worker-1', 'worker-2', 'verifier-1');
            return jsonResponse({
              run: makeRunWire({ title: '3-Wave DAG test', state: 'SETTLED', totalTurnsUsed: 4, revision: 2 }),
              members: members.map((m) =>
                makeMemberWire({ ...m, profileId: PROFILE_ID, memberState: 'WAITING', attemptEpoch: 1, turnsUsed: 1 }),
              ),
              acceptanceCriteria: [],
              verificationPanel: null,
              verdicts: [],
              driverStatus: 'IDLE',
              terminalDisposition: 'DELIVERED',
            });
          });
        }
        return Promise.resolve(
          makeBaseGatewayFallback(url, method, {
            profiles: [makeProfileWire('codex', 'gpt-6.2-astra', 'high')],
          }),
        );
      },
    });

    const controller = new AbortController();
    const runPromise = runComposerDag({
      client,
      scope,
      registeredScope,
      count: 4,
      provider: 'codex',
      modelId: 'gpt-6.2-astra',
      effect: 'high',
      workspaceHostPath: HOST_PATH,
      stagedDagWaves: true,
      pollIntervalMs: 5,
      agentSlots: [
        { slotIndex: 1, rosterName: 'coordinator', role: 'COORDINATOR', provider: 'codex', modelId: 'gpt-6.2-astra', effect: 'high' },
        { slotIndex: 2, rosterName: 'worker-1', role: 'WORKER', provider: 'codex', modelId: 'gpt-6.2-astra', effect: 'high' },
        { slotIndex: 3, rosterName: 'worker-2', role: 'WORKER', provider: 'codex', modelId: 'gpt-6.2-astra', effect: 'high' },
        { slotIndex: 4, rosterName: 'verifier-1', role: 'VERIFIER', provider: 'codex', modelId: 'gpt-6.2-astra', effect: 'high' },
      ],
      prompt: 'Execute 3-Wave DAG',
      observer: {
        onCreateRequested: () => undefined,
        onRun: () => undefined,
        onSnapshot: () => undefined,
        onOutcome: () => undefined,
      },
      signal: controller.signal,
    });

    await waitFor(() => {
      expect(dispatchOrder).toEqual(['coordinator']);
    });
    wave1Gate.resolve();
    await runPromise;

    expect(recordedWorktreePaths).toEqual([HOST_PATH]);
    expect(recordedWorktreePaths).not.toContain('herterarchy');
    expect(dispatchOrder[0]).toBe('coordinator');
    expect(dispatchOrder.slice(1, 3).sort()).toEqual(['worker-1', 'worker-2']);
    expect(dispatchOrder[3]).toBe('verifier-1');

    rejectWave1With400 = true;
    await expect(
      runComposerDag({
        client,
        scope,
        registeredScope,
        count: 3,
        provider: 'codex',
        modelId: 'gpt-6.2-astra',
        effect: 'high',
        workspaceHostPath: HOST_PATH,
        stagedDagWaves: true,
        pollIntervalMs: 5,
        prompt: 'Verify 400 rejection semantics',
        observer: {
          onCreateRequested: () => undefined,
          onRun: () => undefined,
          onSnapshot: () => undefined,
          onOutcome: () => undefined,
        },
        signal: controller.signal,
      }),
    ).rejects.toThrow(/worktreePath must be absolute/);
  });

  it('projects live 3-Wave DAG nodes, edges, KPIs, and node output streams in DagStudioCanvasView without duplicate composer preview', async () => {
    const user = userEvent.setup();
    const wave1Gate = createDeferred();
    const wave2Gate = createDeferred();
    const dispatchWorktrees: string[] = [];
    const createdMembers = new Map<
      string,
      {
        readonly memberId: string;
        readonly rosterName: string;
        readonly roleKind: 'COORDINATOR' | 'WORKER' | 'VERIFIER';
        activeSnapshotId: string | null;
        turnsUsed: number;
      }
    >();

    const gatewayFetch: typeof fetch = vi.fn<typeof fetch>((input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? 'GET';
      const rawBody = typeof init?.body === 'string' ? init.body : '';

      if (url.endsWith(`/diagnostics/console/workspaces/${PROJECT_ID}/dag-runs/launch`) && method === 'POST') {
        dispatchWorktrees.push(readStr(parseJsonRecord(rawBody), 'workspaceHostPath'));
        const coordId = parseDagRunMemberId('11111111-1111-4111-8111-111111111201');
        const w1Id = parseDagRunMemberId('11111111-1111-4111-8111-111111111202');
        const w2Id = parseDagRunMemberId('11111111-1111-4111-8111-111111111203');
        const verId = parseDagRunMemberId('11111111-1111-4111-8111-111111111204');
        createdMembers.set(coordId, { memberId: coordId, rosterName: 'coordinator', roleKind: 'COORDINATOR', activeSnapshotId: '77777777-7777-4777-8777-777777777201', turnsUsed: 0 });
        createdMembers.set(w1Id, { memberId: w1Id, rosterName: 'worker-1', roleKind: 'WORKER', activeSnapshotId: null, turnsUsed: 0 });
        createdMembers.set(w2Id, { memberId: w2Id, rosterName: 'worker-2', roleKind: 'WORKER', activeSnapshotId: null, turnsUsed: 0 });
        createdMembers.set(verId, { memberId: verId, rosterName: 'verifier-1', roleKind: 'VERIFIER', activeSnapshotId: null, turnsUsed: 0 });
        void wave1Gate.promise.then(() => {
          const c = createdMembers.get(coordId);
          const w1 = createdMembers.get(w1Id);
          const w2 = createdMembers.get(w2Id);
          if (c) c.turnsUsed = 1;
          if (w1) w1.activeSnapshotId = '77777777-7777-4777-8777-777777777202';
          if (w2) w2.activeSnapshotId = '77777777-7777-4777-8777-777777777203';
        });
        void wave2Gate.promise.then(() => {
          const w1 = createdMembers.get(w1Id);
          const w2 = createdMembers.get(w2Id);
          const v = createdMembers.get(verId);
          if (w1) w1.turnsUsed = 1;
          if (w2) w2.turnsUsed = 1;
          if (v) {
            v.activeSnapshotId = '77777777-7777-4777-8777-777777777204';
            v.turnsUsed = 1;
          }
        });
        return Promise.resolve(
          makeLaunchEnvelope(
            makeRunWire({ title: 'Live 3-Wave DAG Studio Verification', state: 'ACTIVE' }),
            Array.from(createdMembers.values()).map((m) =>
              makeMemberWire({
                ...m,
                profileId: PROFILE_ID,
                memberState: m.roleKind === 'COORDINATOR' ? 'WORKING' : 'WAITING',
                attemptEpoch: m.activeSnapshotId !== null ? 2 : 0,
              }),
            ),
            'RUNNING',
          ),
        );
      }
      if (url.endsWith(`/dag-runs/${RUN_ID}`) && method === 'GET') {
        const completedCount = Array.from(createdMembers.values()).filter((m) => m.turnsUsed > 0).length;
        const allSettled = createdMembers.size === 4 && completedCount === 4;
        return Promise.resolve(
          jsonResponse({
            run: makeRunWire({
              title: 'Live 3-Wave DAG Studio Verification',
              state: allSettled ? 'SETTLED' : 'ACTIVE',
              totalTurnsUsed: completedCount,
              revision: allSettled ? 3 : 2,
            }),
            members: Array.from(createdMembers.values()).map((m) =>
              makeMemberWire({
                ...m,
                profileId: PROFILE_ID,
                memberState: m.activeSnapshotId !== null && m.turnsUsed === 0 ? 'WORKING' : 'WAITING',
                activeSnapshotId: m.turnsUsed === 0 ? m.activeSnapshotId : null,
                latestSnapshotId: m.activeSnapshotId,
                attemptEpoch: m.activeSnapshotId !== null ? 2 : 0,
              }),
            ),
            acceptanceCriteria: [],
            verificationPanel: null,
            verdicts: [],
            driverStatus: allSettled ? 'IDLE' : 'RUNNING',
            ...(allSettled ? { terminalDisposition: 'DELIVERED' } : {}),
          }),
        );
      }
      if (url.includes(`/dag-runs/${RUN_ID}/events`) && method === 'GET') {
        return Promise.resolve(jsonResponse({ events: [], nextAfterSeq: null, hasMore: false }));
      }
      if (url.includes('/execution-snapshots/') && url.includes('/output-stream')) {
        const snapshotId = url.split('/execution-snapshots/')[1]?.split('/')[0] ?? '';
        const matched = Array.from(createdMembers.values()).find((m) => m.activeSnapshotId === snapshotId);
        return Promise.resolve(
          makeSnapshotSseResponse(snapshotId, `CLI output from @${matched?.rosterName ?? 'agent'}`),
        );
      }
      return Promise.resolve(makeBaseGatewayFallback(url, method));
    });

    renderTestApp(gatewayFetch);

    const sidebar = screen.getByLabelText('프로젝트와 최근 스레드');
    await waitFor(() => {
      expect(within(sidebar).getByTestId<HTMLSelectElement>('project-switcher').value).toBe(PROJECT_ID);
    });

    await user.click(screen.getByRole('button', { name: 'DAG 모드' }));
    await user.click(screen.getByTestId('agent-count-option-4'));
    await user.selectOptions(screen.getByTestId<HTMLSelectElement>('composer-slot-role-3'), 'WORKER');
    await user.selectOptions(screen.getByTestId<HTMLSelectElement>('composer-slot-role-4'), 'VERIFIER');
    await user.type(screen.getByLabelText('프롬프트 입력'), '3-Wave DAG live verification');
    await user.click(screen.getByRole('button', { name: '보내기' }));

    const studio = await screen.findByTestId('dag-studio-canvas-view');
    expect(studio.textContent).not.toContain('표시할 DAG 노드가 없습니다');
    expect(screen.queryByRole('figure', { name: 'DAG 실행 흐름 예시' })).toBeNull();
    expect(screen.queryByLabelText('프롬프트 입력')).toBeNull();

    await waitFor(() => {
      expect(createdMembers.size).toBe(4);
    });
    const allCreated = Array.from(createdMembers.values());
    const coord = allCreated.find((m) => m.roleKind === 'COORDINATOR');
    const workers = allCreated.filter((m) => m.roleKind === 'WORKER');
    const verifier = allCreated.find((m) => m.roleKind === 'VERIFIER');
    const [worker1, worker2] = workers;
    if (!coord || !worker1 || !worker2 || !verifier) {
      throw new Error('Missing expected 3-Wave members');
    }

    await waitFor(() => {
      expect(within(studio).getByTestId(`dag-studio-node-${coord.memberId}`)).toBeTruthy();
      expect(within(studio).getByTestId(`dag-studio-node-${worker1.memberId}`)).toBeTruthy();
      expect(within(studio).getByTestId(`dag-studio-node-${worker2.memberId}`)).toBeTruthy();
      expect(within(studio).getByTestId(`dag-studio-node-${verifier.memberId}`)).toBeTruthy();
    });

    expect(within(studio).getByTestId(`dag-studio-node-${worker1.memberId}`).getAttribute('data-node-status')).toBe('pending');
    expect(within(studio).getByTestId(`dag-studio-node-${verifier.memberId}`).getAttribute('data-node-status')).toBe('pending');

    wave1Gate.resolve();
    await waitFor(() => {
      expect(within(studio).getByTestId(`dag-studio-node-${coord.memberId}`).getAttribute('data-node-status')).toBe('verified');
    });

    wave2Gate.resolve();
    await waitFor(() => {
      expect(within(studio).getByTestId(`dag-studio-node-${verifier.memberId}`).getAttribute('data-node-status')).toBe('verified');
    });

    expect(dispatchWorktrees).toEqual([HOST_PATH]);
    expect(within(studio).getByTestId('dag-card-verified-nodes').textContent).toContain('4 / 4');
    expect(within(studio).getByTestId('dag-canonical-settlement-badge').textContent).toContain('원본 반영 완료');

    await user.click(within(studio).getByTestId(`dag-studio-node-${coord.memberId}`));
    expect(screen.getByTestId('dag-studio-canvas-view')).toBeTruthy();
    await waitFor(() => {
      expect(within(studio).getByTestId('dag-agent-execution-screen').textContent).toContain('CLI output from @coordinator');
    });
  });

  it('opens DagStudioCanvasView with 3-Wave DAG nodes and member snapshot stream when clicking a persisted child DAG branch in ProjectSidebar', async () => {
    const user = userEvent.setup();
    const DISCUSSION_ID = 'disc-parent-3wave';
    const COORD_ID = parseDagRunMemberId('11111111-1111-4111-8111-111111111111');
    const WORKER_1_ID = parseDagRunMemberId('22222222-2222-4222-8222-222222222221');
    const WORKER_2_ID = parseDagRunMemberId('22222222-2222-4222-8222-222222222223');
    const VERIFIER_ID = parseDagRunMemberId('33333333-3333-4333-8333-333333333331');
    const SNAP_COORD = '77777777-7777-4777-8777-777777777771';
    const SNAP_W1 = '77777777-7777-4777-8777-777777777772';

    const membersWire = [
      makeMemberWire({ memberId: COORD_ID, rosterName: 'coordinator', roleKind: 'COORDINATOR', profileId: PROFILE_ID, memberState: 'WAITING', activeSnapshotId: SNAP_COORD, attemptEpoch: 2, turnsUsed: 1 }),
      makeMemberWire({ memberId: WORKER_1_ID, rosterName: 'worker-1', roleKind: 'WORKER', profileId: PROFILE_ID, memberState: 'WAITING', activeSnapshotId: SNAP_W1, attemptEpoch: 2, turnsUsed: 1 }),
      makeMemberWire({ memberId: WORKER_2_ID, rosterName: 'worker-2', roleKind: 'WORKER', profileId: PROFILE_ID, memberState: 'WAITING', turnsUsed: 1 }),
      makeMemberWire({ memberId: VERIFIER_ID, rosterName: 'verifier-1', roleKind: 'VERIFIER', profileId: PROFILE_ID, memberState: 'WAITING', turnsUsed: 1 }),
    ];
    const runWire = makeRunWire({ title: '3-Wave 자식 DAG 브랜치 실행', state: 'SETTLED', totalTurnsUsed: 4, revision: 3 });

    const reloadFetch: typeof fetch = vi.fn<typeof fetch>((input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? 'GET';

      if (url.includes(`/orchestrations/workspaces/${PROJECT_ID}/dag-runs?`)) {
        return Promise.resolve(jsonResponse({ runs: [runWire] }));
      }
      if (url.includes(`/dag-runs/${RUN_ID}/events`)) {
        return Promise.resolve(
          jsonResponse({
            events: [makeBoardEvent(RUN_ID, '@all\ncoordinator: 설계 조율\nworker-1: 핵심 구현\nworker-2: 테스트 보강\nverifier-1: 최종 검증')],
            nextAfterSeq: null,
            hasMore: false,
          }),
        );
      }
      if (url.endsWith(`/dag-runs/${RUN_ID}`)) {
        return Promise.resolve(
          jsonResponse({
            run: runWire,
            members: membersWire,
            acceptanceCriteria: [],
            verificationPanel: null,
            verdicts: [
              {
                verdictId: 'aaaaaaaa-1111-4111-8111-111111111111',
                requestId: REQUEST_ID,
                panelId: 'aaaaaaaa-2222-4222-8222-222222222222',
                dagRunId: RUN_ID,
                verifierMemberId: VERIFIER_ID,
                outcome: 'ACCEPTED',
                rationale: 'All checks passed',
                reviewedDiffDigestHex: 'c'.repeat(64),
                recordedAtMs: 1_795_000_009_000,
                replayed: false,
              },
            ],
          }),
        );
      }
      if (url.includes('/execution-snapshots/') && url.includes('/output-stream')) {
        const snapshotId = url.split('/execution-snapshots/')[1]?.split('/')[0] ?? '';
        const text = snapshotId === SNAP_W1 ? 'Persisted output from @worker-1' : 'Persisted output from @coordinator';
        return Promise.resolve(makeSnapshotSseResponse(snapshotId, text));
      }
      return Promise.resolve(
        makeBaseGatewayFallback(url, method, {
          registeredScope: true,
          discussions: [makeDiscussionSessionWire(DISCUSSION_ID, '3-Wave DAG 검증', true)],
          itemMetadata: [
            {
              item_kind: 'dag',
              item_id: RUN_ID,
              workspace_id: PROJECT_ID,
              custom_title: '3-Wave 자식 DAG 브랜치 실행',
              is_favorite: false,
              updated_at_ms: 1_795_000_002_000,
              parent_item_id: DISCUSSION_ID,
              execution_mode: 'dag',
            },
          ],
          profiles: [makeProfileWire('codex', 'gpt-6.2-astra', 'high')],
        }),
      );
    });

    renderTestApp(reloadFetch);

    const sidebar = screen.getByLabelText('프로젝트와 최근 스레드');
    const dagChildRow = await within(sidebar).findByTestId(`sidebar-project-thread-exec-${RUN_ID}`);
    await user.click(within(dagChildRow).getByRole('button', { name: /3-Wave 자식 DAG 브랜치 실행/ }));

    const studio = await screen.findByTestId('dag-studio-canvas-view');
    expect(studio.textContent).not.toContain('표시할 DAG 노드가 없습니다');
    expect(within(studio).getByTestId(`dag-studio-node-${COORD_ID}`)).toBeTruthy();
    expect(within(studio).getByTestId(`dag-studio-node-${WORKER_1_ID}`)).toBeTruthy();
    expect(within(studio).getByTestId(`dag-studio-node-${WORKER_2_ID}`)).toBeTruthy();
    expect(within(studio).getByTestId(`dag-studio-node-${VERIFIER_ID}`)).toBeTruthy();
    expect(within(studio).getByTestId('dag-card-verified-nodes').textContent).toContain('4 / 4');

    await user.click(within(studio).getByTestId(`dag-studio-node-${WORKER_1_ID}`));
    expect(screen.getByTestId('dag-studio-canvas-view')).toBeTruthy();
    await waitFor(() => {
      expect(within(studio).getByTestId('dag-agent-execution-screen').textContent).toContain('Persisted output from @worker-1');
    });
  });

  it('restarts a failed persisted mixed-model DAG run in-place without reverting to all-GPT or header title prompt', async () => {
    const user = userEvent.setup();
    const FAILED_RUN_ID = parseDagRunId('87f4c908-51b7-5b5b-9891-f7eb2e4f7317');
    const RESTARTED_RUN_ID = parseDagRunId('99f4c908-51b7-5b5b-9891-f7eb2e4f9999');
    const DISCUSSION_ID = 'disc-01a20898-180b-75e2-b353-72a511e80d0e';
    const COORD_ID = parseDagRunMemberId('f3a6c471-b3f1-461d-9041-5539f7e360b3');
    const WORKER_ID = parseDagRunMemberId('ef43c23f-3376-4511-856d-13c40c96c4c8');
    const VERIFIER_ID = parseDagRunMemberId('da78dc57-e75f-4612-990c-321a02530d52');
    const PROF_CARBON = parseProfileId('01a20b91-fa92-7d70-b684-027573f6915f');
    const PROF_NEON = parseProfileId('01a20b91-face-7eb2-8e0e-c2df4038561c');
    const PROF_ASTRA = parseProfileId('01a20b8f-b964-70d2-bcfa-58c940ae2271');
    const ORIGINAL_PLAN_PROMPT =
      '# 목표와 실행 범위\n\n작업 루트는 `/workspace/herterarchy`다.\n회차별 종료 커밋과 부재중 알림 복구를 검증한다.';

    const addedMembers: Array<{ readonly rosterName: string; readonly profileId: string }> = [];
    const postedBodies: string[] = [];
    const upsertedMeta: Array<Readonly<Record<string, unknown>>> = [];
    const deletedRunIds: string[] = [];

    const profilesPayload = [
      makeProfileWire('agy', 'gemini-4-carbon', 'medium', PROF_CARBON),
      makeProfileWire('agy', 'gemini-4-neon', 'extra', PROF_NEON),
      makeProfileWire('codex', 'gpt-6.2-astra', 'high', PROF_ASTRA),
    ];
    const failedRunWire = makeRunWire({
      dagRunId: FAILED_RUN_ID,
      title: '# 목표와 실행 범위',
      state: 'ABORTED',
      maxMembers: 3,
      maxTotalTurns: 6,
      totalTurnsUsed: 2,
      revision: 2,
    });
    const restartedRunWire = makeRunWire({
      dagRunId: RESTARTED_RUN_ID,
      title: '# 목표와 실행 범위',
      state: 'ACTIVE',
      maxMembers: 3,
      maxTotalTurns: 12,
    });
    const discussionWire = makeDiscussionSessionWire(DISCUSSION_ID, '회차별 토론 종료 확정');

    const restartFetch: typeof fetch = vi.fn<typeof fetch>((input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? 'GET';
      const bodyStr = typeof init?.body === 'string' ? init.body : '';

      if (url.endsWith('/diagnostics/console/item-metadata') && method === 'POST') {
        upsertedMeta.push(parseJsonRecord(bodyStr));
        return Promise.resolve(jsonResponse({ items: [] }));
      }
      if (url.includes(`/diagnostics/console/discussions/${DISCUSSION_ID}`) && method === 'PATCH') {
        return Promise.resolve(jsonResponse(discussionWire));
      }
      if (url.includes('/orchestrations/profiles')) {
        return Promise.resolve(jsonResponse(profilesPayload));
      }
      if (url.includes(`/orchestrations/workspaces/${PROJECT_ID}/dag-runs?`) && method === 'GET') {
        return Promise.resolve(jsonResponse({ runs: [failedRunWire] }));
      }
      if (url.endsWith(`/dag-runs/${FAILED_RUN_ID}`) && method === 'DELETE') {
        deletedRunIds.push(FAILED_RUN_ID);
        return Promise.resolve(jsonResponse({ workspaceId: PROJECT_ID, dagRunId: FAILED_RUN_ID, deleted: true }));
      }
      if (url.endsWith(`/dag-runs/${FAILED_RUN_ID}`) && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            run: failedRunWire,
            members: [
              makeMemberWire({ dagRunId: FAILED_RUN_ID, memberId: COORD_ID, rosterName: 'coordinator', roleKind: 'COORDINATOR', profileId: PROF_CARBON, memberState: 'KILLED' }),
              makeMemberWire({ dagRunId: FAILED_RUN_ID, memberId: WORKER_ID, rosterName: 'worker-1', roleKind: 'WORKER', profileId: PROF_NEON, memberState: 'KILLED' }),
              makeMemberWire({ dagRunId: FAILED_RUN_ID, memberId: VERIFIER_ID, rosterName: 'verifier-1', roleKind: 'VERIFIER', profileId: PROF_ASTRA, memberState: 'KILLED' }),
            ],
            acceptanceCriteria: [],
            verificationPanel: null,
            verdicts: [],
          }),
        );
      }
      if (url.includes(`/dag-runs/${FAILED_RUN_ID}/events`) && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            events: [
              makeBoardEvent(
                FAILED_RUN_ID,
                `@all\ncoordinator: Decompose task waves/slices, enforce disjoint write_files, and gate settlement.\nworker-1: Execute isolated slice\nverifier-1: Independently verify GateProof\nReturn your findings as your CLI response.\n\n${ORIGINAL_PLAN_PROMPT}`,
              ),
            ],
            nextAfterSeq: null,
            hasMore: false,
          }),
        );
      }
      if (url.endsWith(`/dag-runs/${RESTARTED_RUN_ID}`) && method === 'GET') {
        return Promise.resolve(jsonResponse({ run: restartedRunWire, members: [], acceptanceCriteria: [], verificationPanel: null, verdicts: [] }));
      }
      if (url.includes(`/dag-runs/${RESTARTED_RUN_ID}/events`) && method === 'GET') {
        return Promise.resolve(jsonResponse({ events: [], nextAfterSeq: null, hasMore: false }));
      }
      if (url.endsWith(`/diagnostics/console/workspaces/${PROJECT_ID}/dag-runs/launch`) && method === 'POST') {
        const rec = parseJsonRecord(bodyStr);
        postedBodies.push(readStr(rec, 'prompt'));
        const slots = Array.isArray(rec.agentSlots) ? rec.agentSlots : [];
        for (const rawSlot of slots) {
          const slotRec = parseJsonRecord(JSON.stringify(rawSlot));
          const role = readStr(slotRec, 'role');
          const modelId = readStr(slotRec, 'modelId');
          const effect = readStr(slotRec, 'effect');
          const matchedProfile =
            modelId === 'gemini-4-carbon' && effect === 'medium'
              ? PROF_CARBON
              : modelId === 'gemini-4-neon' && effect === 'extra'
                ? PROF_NEON
                : PROF_ASTRA;
          addedMembers.push({
            rosterName: role === 'COORDINATOR' ? 'coordinator' : role === 'VERIFIER' ? 'verifier-1' : 'worker-1',
            profileId: matchedProfile,
          });
        }
        return Promise.resolve(
          makeLaunchEnvelope(
            { ...restartedRunWire, state: 'SETTLED' },
            [
              makeMemberWire({ dagRunId: RESTARTED_RUN_ID, memberId: COORD_ID, rosterName: 'coordinator', roleKind: 'COORDINATOR', profileId: PROF_CARBON, memberState: 'WAITING' }),
              makeMemberWire({ dagRunId: RESTARTED_RUN_ID, memberId: WORKER_ID, rosterName: 'worker-1', roleKind: 'WORKER', profileId: PROF_NEON, memberState: 'WAITING' }),
              makeMemberWire({ dagRunId: RESTARTED_RUN_ID, memberId: VERIFIER_ID, rosterName: 'verifier-1', roleKind: 'VERIFIER', profileId: PROF_ASTRA, memberState: 'WAITING' }),
            ],
            'IDLE',
          ),
        );
      }
      return Promise.resolve(
        makeBaseGatewayFallback(url, method, {
          registeredScope: true,
          discussions: [discussionWire],
          itemMetadata: [
            {
              item_kind: 'dag',
              item_id: FAILED_RUN_ID,
              workspace_id: PROJECT_ID,
              custom_title: '회차별 토론 종료 확정과 부재중 알림 복구',
              is_favorite: false,
              updated_at_ms: 1_795_490_446_109,
              parent_item_id: DISCUSSION_ID,
              execution_mode: 'dag',
            },
          ],
        }),
      );
    });

    renderTestApp(restartFetch);

    const sidebar = screen.getByLabelText('프로젝트와 최근 스레드');
    const dagChildRow = await within(sidebar).findByTestId(`sidebar-project-thread-exec-${FAILED_RUN_ID}`);
    await user.click(within(dagChildRow).getByRole('button', { name: /회차별 토론 종료 확정과 부재중 알림 복구/ }));

    const studio = await screen.findByTestId('dag-studio-canvas-view');
    expect(within(studio).getByTestId(`dag-studio-node-${COORD_ID}`).textContent).toContain('gemini-4-carbon · medium');
    expect(within(studio).getByTestId(`dag-studio-node-${WORKER_ID}`).textContent).toContain('gemini-4-neon · extra');
    expect(within(studio).getByTestId(`dag-studio-node-${VERIFIER_ID}`).textContent).toContain('gpt-6.2-astra · high');

    await user.click(within(studio).getByRole('button', { name: /실패 단계\(Stage 1\)부터 다시 시작/ }));

    await waitFor(() => {
      expect(addedMembers).toHaveLength(3);
    });
    expect(addedMembers).toEqual([
      { rosterName: 'coordinator', profileId: PROF_CARBON },
      { rosterName: 'worker-1', profileId: PROF_NEON },
      { rosterName: 'verifier-1', profileId: PROF_ASTRA },
    ]);
    expect(postedBodies[0]).toContain('# 목표와 실행 범위');
    expect(postedBodies[0]).toContain('회차별 종료 커밋과 부재중 알림 복구를 검증한다.');

    await waitFor(() => {
      expect(deletedRunIds).toContain(FAILED_RUN_ID);
    });
    expect(upsertedMeta.some((m) => 'is_deleted' in m)).toBe(false);
    expect(
      upsertedMeta.some(
        (m) =>
          m.item_kind === 'dag' &&
          m.item_id === RESTARTED_RUN_ID &&
          m.parent_item_id === DISCUSSION_ID &&
          m.execution_mode === 'dag',
      ),
    ).toBe(true);
    expect(screen.getByTestId('dag-studio-canvas-view')).toBeTruthy();
  });

  it('pauses backend DAG run via /pause without aborting, preserves per-node SQLite executionPreference across exit/reload, and resumes from paused stage without memory refs or carbon-high stamping', async () => {
    const user = userEvent.setup();
    const LIVE_RUN_ID = parseDagRunId('4ae48862-51b7-4b5b-9891-f7eb2e4f7317');
    const RESUMED_RUN_ID = parseDagRunId('8e7687b2-51b7-4b5b-9891-f7eb2e4f9999');
    const COORD_ID = parseDagRunMemberId('11111111-2222-4333-8444-111111111111');
    const WORKER_ID = parseDagRunMemberId('22222222-2222-4333-8444-222222222222');
    const VERIFIER_ID = parseDagRunMemberId('33333333-2222-4333-8444-333333333333');
    const PROF_CARBON_MED = parseProfileId('aaaa1111-1111-4111-8111-111111111111');
    const PROF_NEON_EXTRA = parseProfileId('bbbb2222-2222-4222-8222-222222222222');
    const PROF_ASTRA_HIGH = parseProfileId('cccc3333-3333-4333-8333-333333333333');
    const ORIGINAL_PROMPT = 'SQLite authority regression verification prompt for Stage 2 resume without memory refs.';

    let liveRunState: 'ACTIVE' | 'ABORTED' = 'ACTIVE';
    let liveDriverStatus: 'RUNNING' | 'PAUSED' = 'RUNNING';
    const pauseCalls: string[] = [];
    const abortCalls: string[] = [];
    const singleProfileLookups: string[] = [];
    const createdProfiles: Array<{ readonly cliEngine: 'codex' | 'agy'; readonly modelId: string; readonly effect: string }> = [];
    const resumedAddedMembers: Array<{ readonly rosterName: string; readonly profileId: string }> = [];
    const resumedDispatchedRosters: string[] = [];
    const liveBoardBody = `@all\ncoordinator: Decompose task waves/slices, enforce disjoint write_files, and gate settlement.\nworker-1: Execute Stage 2 implementation\nverifier-1: Verify Stage 3 gate\nReturn your findings as your CLI response.\n\n${ORIGINAL_PROMPT}`;

    const carbonPref = { cliEngine: 'agy' as const, preferredModel: 'gemini-4-carbon', preferredReasoning: 'medium', capabilities: [], rolePromptDigestHex: null };
    const astraPref = { cliEngine: 'codex' as const, preferredModel: 'gpt-6.2-astra', preferredReasoning: 'high', capabilities: [], rolePromptDigestHex: null };
    const discussionWire = makeDiscussionSessionWire('disc-pause-resume', 'Pause & SQLite Stage 2 Resume');

    const makeLiveRun = () =>
      makeRunWire({
        dagRunId: LIVE_RUN_ID,
        title: 'Pause & SQLite Stage 2 Resume',
        state: liveRunState,
        maxMembers: 3,
        maxTotalTurns: 12,
        totalTurnsUsed: 1,
        revision: liveRunState === 'ABORTED' ? 3 : 2,
      });

    const makeLiveMembers = () => [
      makeMemberWire({ dagRunId: LIVE_RUN_ID, memberId: COORD_ID, rosterName: 'coordinator', roleKind: 'COORDINATOR', profileId: PROF_CARBON_MED, memberState: 'WAITING', attemptEpoch: 1, turnsUsed: 1, executionPreference: carbonPref }),
      makeMemberWire({
        dagRunId: LIVE_RUN_ID,
        memberId: WORKER_ID,
        rosterName: 'worker-1',
        roleKind: 'WORKER',
        profileId: PROF_NEON_EXTRA,
        memberState: liveRunState === 'ABORTED' ? 'KILLED' : liveDriverStatus === 'PAUSED' ? 'WAKE_QUEUED' : 'WORKING',
        attemptEpoch: 1,
        executionPreference: null,
      }),
      makeMemberWire({ dagRunId: LIVE_RUN_ID, memberId: VERIFIER_ID, rosterName: 'verifier-1', roleKind: 'VERIFIER', profileId: PROF_ASTRA_HIGH, memberState: liveRunState === 'ABORTED' ? 'KILLED' : 'WAITING', executionPreference: astraPref }),
    ];

    const resumedRunWire = makeRunWire({ dagRunId: RESUMED_RUN_ID, title: 'Pause & SQLite Stage 2 Resume', state: 'ACTIVE', maxMembers: 3, maxTotalTurns: 12 });

    const makeBackendFetch = (): typeof fetch =>
      vi.fn<typeof fetch>((input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const method = init?.method ?? 'GET';
        const bodyStr = typeof init?.body === 'string' ? init.body : '';

        if (url.includes('/diagnostics/console/discussions/disc-pause-resume') && method === 'PATCH') {
          return Promise.resolve(jsonResponse(discussionWire));
        }
        if (url.endsWith('/diagnostics/console/item-metadata') && method === 'POST') {
          return Promise.resolve(jsonResponse({ items: [] }));
        }
        if (url.endsWith(`/orchestrations/profiles/${PROF_NEON_EXTRA}`) && method === 'GET') {
          singleProfileLookups.push(PROF_NEON_EXTRA);
          return Promise.resolve(jsonResponse(makeProfileWire('agy', 'gemini-4-neon', 'extra', PROF_NEON_EXTRA)));
        }
        if (url.includes(`/orchestrations/workspaces/${PROJECT_ID}/dag-runs?`) && method === 'GET') {
          return Promise.resolve(jsonResponse({ runs: [makeLiveRun()] }));
        }
        if (url.endsWith(`/dag-runs/${LIVE_RUN_ID}/pause`) && method === 'POST') {
          pauseCalls.push(LIVE_RUN_ID);
          liveDriverStatus = 'PAUSED';
          return Promise.resolve(jsonResponse({ run: makeLiveRun(), members: makeLiveMembers(), driverStatus: 'PAUSED', terminalDisposition: null }));
        }
        if (url.endsWith(`/dag-runs/${LIVE_RUN_ID}/abort`) && method === 'POST') {
          abortCalls.push(LIVE_RUN_ID);
          liveRunState = 'ABORTED';
          return Promise.resolve(jsonResponse(makeLiveRun()));
        }
        if (url.endsWith(`/dag-runs/${LIVE_RUN_ID}`) && method === 'GET') {
          return Promise.resolve(jsonResponse({ run: makeLiveRun(), members: makeLiveMembers(), acceptanceCriteria: [], verificationPanel: null, verdicts: [], driverStatus: liveDriverStatus }));
        }
        if (url.includes(`/dag-runs/${LIVE_RUN_ID}/events`) && method === 'GET') {
          return Promise.resolve(jsonResponse({ events: [makeBoardEvent(LIVE_RUN_ID, liveBoardBody)], nextAfterSeq: null, hasMore: false }));
        }
        if (url.endsWith(`/diagnostics/console/workspaces/${PROJECT_ID}/dag-runs/launch`) && method === 'POST') {
          const rec = parseJsonRecord(bodyStr);
          const slots = Array.isArray(rec.agentSlots) ? rec.agentSlots : [];
          for (const rawSlot of slots) {
            const slotRec = parseJsonRecord(JSON.stringify(rawSlot));
            const role = readStr(slotRec, 'role');
            const provider = readStr(slotRec, 'provider') === 'agy' ? 'agy' : 'codex';
            const modelId = readStr(slotRec, 'modelId');
            const effect = readStr(slotRec, 'effect');
            const rosterName = role === 'COORDINATOR' ? 'coordinator' : role === 'VERIFIER' ? 'verifier-1' : 'worker-1';
            const profileId = rosterName === 'coordinator' ? PROF_CARBON_MED : rosterName === 'worker-1' ? PROF_NEON_EXTRA : PROF_ASTRA_HIGH;
            createdProfiles.push({ cliEngine: provider, modelId, effect });
            resumedAddedMembers.push({ rosterName, profileId });
            resumedDispatchedRosters.push(rosterName);
          }
          return Promise.resolve(
            makeLaunchEnvelope(
              { ...resumedRunWire, state: 'SETTLED' },
              makeLiveMembers().map((m) => ({ ...m, dagRunId: RESUMED_RUN_ID, memberState: 'WAITING', turnsUsed: 1 })),
              'IDLE',
            ),
          );
        }
        if (url.endsWith(`/dag-runs/${RESUMED_RUN_ID}`) && method === 'GET') {
          return Promise.resolve(jsonResponse({ run: resumedRunWire, members: [], acceptanceCriteria: [], verificationPanel: null, verdicts: [] }));
        }
        if (url.includes(`/dag-runs/${RESUMED_RUN_ID}/events`) && method === 'GET') {
          return Promise.resolve(jsonResponse({ events: [], nextAfterSeq: null, hasMore: false }));
        }
        return Promise.resolve(
          makeBaseGatewayFallback(url, method, {
            registeredScope: true,
            discussions: [discussionWire],
            itemMetadata: [
              {
                item_kind: 'dag',
                item_id: LIVE_RUN_ID,
                workspace_id: PROJECT_ID,
                custom_title: 'Pause & SQLite Stage 2 Resume',
                is_favorite: false,
                updated_at_ms: 1_795_490_446_109,
                parent_item_id: 'disc-pause-resume',
                execution_mode: 'dag',
              },
            ],
          }),
        );
      });

    const firstMount = renderTestApp(makeBackendFetch());
    const sidebar1 = screen.getByLabelText('프로젝트와 최근 스레드');
    const row1 = await within(sidebar1).findByTestId(`sidebar-project-thread-exec-${LIVE_RUN_ID}`);
    await user.click(within(row1).getByRole('button', { name: /Pause & SQLite Stage 2 Resume/ }));

    const studio1 = await screen.findByTestId('dag-studio-canvas-view');
    await waitFor(() => {
      expect(within(studio1).getByTestId(`dag-studio-node-${COORD_ID}`).textContent).toContain('gemini-4-carbon · medium');
      expect(within(studio1).getByTestId(`dag-studio-node-${WORKER_ID}`).textContent).toContain('gemini-4-neon · extra');
      expect(within(studio1).getByTestId(`dag-studio-node-${VERIFIER_ID}`).textContent).toContain('gpt-6.2-astra · high');
    });
    expect(singleProfileLookups).toContain(PROF_NEON_EXTRA);

    await user.click(within(studio1).getByTestId('dag-pause-button'));
    await waitFor(() => {
      expect(pauseCalls).toEqual([LIVE_RUN_ID]);
    });
    expect(abortCalls).toEqual([]);
    expect(within(studio1).getByTestId('dag-overall-verdict-pill').textContent).toContain('일시 중단됨');
    expect(within(studio1).getByTestId('dag-retry-from-stage-button').textContent).toContain('중단 지점(Stage 2)부터 이어하기');

    firstMount.unmount();
    expect(abortCalls).toEqual([]);

    renderTestApp(makeBackendFetch());
    const sidebar2 = screen.getByLabelText('프로젝트와 최근 스레드');
    const row2 = await within(sidebar2).findByTestId(`sidebar-project-thread-exec-${LIVE_RUN_ID}`);
    await user.click(within(row2).getByRole('button', { name: /Pause & SQLite Stage 2 Resume/ }));

    const studio2 = await screen.findByTestId('dag-studio-canvas-view');
    await waitFor(() => {
      expect(within(studio2).getByTestId(`dag-studio-node-${COORD_ID}`).getAttribute('data-node-status')).toBe('verified');
      expect(within(studio2).getByTestId('dag-overall-verdict-pill').textContent).toContain('일시 중단됨');
    });
    expect(within(studio2).getByTestId(`dag-studio-node-${WORKER_ID}`).textContent).toContain('gemini-4-neon · extra');
    expect(within(studio2).getByTestId(`dag-studio-node-${VERIFIER_ID}`).textContent).toContain('gpt-6.2-astra · high');

    await user.click(within(studio2).getByTestId('dag-retry-from-stage-button'));
    await waitFor(() => {
      expect(resumedAddedMembers).toHaveLength(3);
    });
    expect(createdProfiles).toEqual([
      { cliEngine: 'agy', modelId: 'gemini-4-carbon', effect: 'medium' },
      { cliEngine: 'agy', modelId: 'gemini-4-neon', effect: 'extra' },
      { cliEngine: 'codex', modelId: 'gpt-6.2-astra', effect: 'high' },
    ]);
    await waitFor(() => {
      expect(resumedDispatchedRosters).toEqual(['coordinator', 'worker-1', 'verifier-1']);
    });
  });

  it('fails closed on stage retry when SQLite member profile resolution fails while preserving paused UI state', async () => {
    const user = userEvent.setup();
    const BROKEN_RUN_ID = parseDagRunId('99998888-51b7-4b5b-9891-f7eb2e4f7317');
    const COORD_ID = parseDagRunMemberId('aaaa0001-2222-4333-8444-111111111111');
    const MISSING_PROFILE_ID = parseProfileId('eeee9999-9999-4999-8999-999999999999');
    let createDagRunPostCount = 0;
    let brokenRunState: 'ACTIVE' | 'ABORTED' = 'ACTIVE';

    const makeBrokenRun = () =>
      makeRunWire({
        dagRunId: BROKEN_RUN_ID,
        title: 'Unresolved Profile Fail-Closed Test',
        state: brokenRunState,
        maxMembers: 1,
        revision: brokenRunState === 'ABORTED' ? 3 : 2,
      });

    const failClosedFetch: typeof fetch = vi.fn<typeof fetch>((input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? 'GET';

      if (url.endsWith(`/orchestrations/profiles/${MISSING_PROFILE_ID}`)) {
        return Promise.resolve(jsonResponse({ code: 'NOT_FOUND', message: 'Profile deleted' }, 404));
      }
      if (url.includes(`/orchestrations/workspaces/${PROJECT_ID}/dag-runs?`) && method === 'GET') {
        return Promise.resolve(jsonResponse({ runs: [makeBrokenRun()] }));
      }
      if (url.endsWith(`/dag-runs/${BROKEN_RUN_ID}/pause`) && method === 'POST') {
        return Promise.resolve(jsonResponse({ run: makeBrokenRun(), members: [], driverStatus: 'PAUSED' }));
      }
      if (url.endsWith(`/dag-runs/${BROKEN_RUN_ID}/abort`) && method === 'POST') {
        brokenRunState = 'ABORTED';
        return Promise.resolve(jsonResponse(makeBrokenRun()));
      }
      if (url.endsWith(`/dag-runs/${BROKEN_RUN_ID}`) && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            run: makeBrokenRun(),
            members: [
              makeMemberWire({
                dagRunId: BROKEN_RUN_ID,
                memberId: COORD_ID,
                rosterName: 'coordinator',
                roleKind: 'COORDINATOR',
                profileId: MISSING_PROFILE_ID,
                memberState: brokenRunState === 'ABORTED' ? 'KILLED' : 'WORKING',
                executionPreference: null,
              }),
            ],
            acceptanceCriteria: [],
            verificationPanel: null,
            verdicts: [],
          }),
        );
      }
      if (url.includes(`/dag-runs/${BROKEN_RUN_ID}/events`) && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            events: [makeBoardEvent(BROKEN_RUN_ID, '@all\ncoordinator: Plan\nReturn your findings as your CLI response.\n\nOriginal prompt')],
            nextAfterSeq: null,
            hasMore: false,
          }),
        );
      }
      if (
        (url.endsWith(`/diagnostics/console/workspaces/${PROJECT_ID}/dag-runs/launch`) ||
          url.endsWith(`/orchestrations/workspaces/${PROJECT_ID}/dag-runs`)) &&
        method === 'POST'
      ) {
        createDagRunPostCount += 1;
        return Promise.resolve(jsonResponse({}, 500));
      }
      return Promise.resolve(
        makeBaseGatewayFallback(url, method, {
          registeredScope: true,
          discussions: [makeDiscussionSessionWire('disc-fail-closed', 'Unresolved Profile Fail-Closed Test')],
          itemMetadata: [
            {
              item_kind: 'dag',
              item_id: BROKEN_RUN_ID,
              workspace_id: PROJECT_ID,
              custom_title: 'Unresolved Profile Fail-Closed Test',
              is_favorite: false,
              updated_at_ms: 1_795_490_446_109,
              parent_item_id: 'disc-fail-closed',
              execution_mode: 'dag',
            },
          ],
        }),
      );
    });

    renderTestApp(failClosedFetch);

    const sidebar = screen.getByLabelText('프로젝트와 최근 스레드');
    const row = await within(sidebar).findByTestId(`sidebar-project-thread-exec-${BROKEN_RUN_ID}`);
    await user.click(within(row).getByRole('button', { name: /Unresolved Profile Fail-Closed Test/ }));

    const studio = await screen.findByTestId('dag-studio-canvas-view');
    await user.click(within(studio).getByTestId('dag-pause-button'));
    await waitFor(() => {
      expect(within(studio).getByTestId('dag-overall-verdict-pill').textContent).toContain('일시 중단됨');
    });

    await user.click(within(studio).getByTestId('dag-retry-from-stage-button'));

    const banner = await within(studio).findByTestId('dag-gate-error-banner');
    expect(banner.textContent).toContain('기본 모델로 임의 대체하지 않습니다');
    expect(createDagRunPostCount).toBe(0);
    expect(within(studio).getByTestId('dag-overall-verdict-pill').textContent).toContain('일시 중단됨');
    expect(within(studio).getByTestId('dag-retry-from-stage-button').textContent).toContain('중단 지점(Stage 1)부터 이어하기');
  });
});
