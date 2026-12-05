import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/renderer/App';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { runComposerSwarm } from '../../src/renderer/api/runComposerSwarm';
import type { ForgeWorkspaceScope, RegisteredWorkspaceScope } from '../../src/renderer/api/types';
import { RealtimeSyncStore } from '../../src/renderer/stores/realtimeSyncStore';
import { StreamBufferStore } from '../../src/renderer/stores/streamBufferStore';
import {
  parseActivityId,
  parseAssignmentId,
  parseGoalId,
  parseLocationId,
  parseLocationRevision,
  parseNodeId,
  parseProfileId,
  parseProfileRevision,
  parseRequestId,
  parseScopeRevision,
  parseSwarmBoardSeq,
  parseSwarmChannelId,
  parseSwarmMemberId,
  parseSwarmMessageId,
  parseSwarmRunId,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../src/shared/ids';
import type {
  DesktopAppInfo,
  HeterarchyDesktopBridge,
  TerminalCapabilityStatus,
} from '../../src/shared/ipc';

const PROJECT_ID = parseWorkspaceId('fa4d3418-6e8c-4ffe-8a6a-b645a7c20a34');
const LOCATION_ID = parseLocationId('10fa7019-aa41-4e67-a4a0-8095873028c8');
const RUN_ID = parseSwarmRunId('22222222-2222-4222-8222-222222222222');
const CHANNEL_ID = parseSwarmChannelId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
const PROFILE_ID = parseProfileId('55555555-5555-4555-8555-555555555555');
const ACTIVITY_ID = parseActivityId('88888888-8888-4888-8888-888888888888');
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
  return {
    promise,
    resolve: (value: T) => {
      resolveFn?.(value);
    },
  };
}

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

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeSseResponse(chunks: readonly string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

function parseJsonRecord(rawBody: string): Readonly<Record<string, unknown>> {
  const parsed: unknown = JSON.parse(rawBody || '{}');
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {};
  }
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

function makeMemberWire(params: {
  readonly swarmRunId?: string | undefined;
  readonly memberId: string;
  readonly rosterName: string;
  readonly roleKind: 'COORDINATOR' | 'WORKER' | 'VERIFIER';
  readonly profileId: string;
  readonly memberState: 'WAITING' | 'WORKING';
  readonly activeSnapshotId: string | null;
  readonly latestSnapshotId?: string | null | undefined;
  readonly attemptEpoch: number;
  readonly turnsUsed: number;
}): unknown {
  return {
    memberId: params.memberId,
    swarmRunId: params.swarmRunId ?? RUN_ID,
    workspaceId: PROJECT_ID,
    rosterName: params.rosterName,
    roleKind: params.roleKind,
    parentMemberId: null,
    spawnDepth: 0,
    workspaceMode: 'INHERIT',
    worktreePath: null,
    memberState: params.memberState,
    identity: {
      profileId: params.profileId,
      participantId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      principal: { kind: 'trusted_stdio', id: '' },
    },
    committedSeenSeq: params.turnsUsed > 0 ? 1 : 0,
    inflightTargetSeq: 1,
    activeSnapshotId: params.activeSnapshotId,
    ...(params.latestSnapshotId !== undefined
      ? {
          latestSnapshotId: params.latestSnapshotId,
          latestSnapshotAttempt: params.latestSnapshotId !== null ? Math.max(1, params.attemptEpoch) : null,
        }
      : {}),
    attemptEpoch: params.attemptEpoch,
    turnsUsed: params.turnsUsed,
    pingPongPeerId: null,
    pingPongStreak: 0,
    lastOutputCommitOid: null,
    lastOutputTreeBlake3Hex: null,
    createdAtMs: 1_795_000_000_000,
    updatedAtMs: 1_795_000_000_000,
  };
}

function makeDispatchReceiptWire(params: {
  readonly swarmRunId?: string | undefined;
  readonly memberId: string;
  readonly rosterName: string;
  readonly roleKind: 'COORDINATOR' | 'WORKER' | 'VERIFIER';
  readonly profileId: string;
  readonly snapshotId: string;
  readonly activityId?: string | undefined;
  readonly engine: 'codex' | 'agy';
  readonly modelId: string;
  readonly effect: string;
  readonly worktreePath: string;
}): unknown {
  const effectiveRunId = params.swarmRunId ?? RUN_ID;
  const memberWire = makeMemberWire({
    swarmRunId: effectiveRunId,
    memberId: params.memberId,
    rosterName: params.rosterName,
    roleKind: params.roleKind,
    profileId: params.profileId,
    memberState: 'WAITING',
    activeSnapshotId: params.snapshotId,
    attemptEpoch: 2,
    turnsUsed: 1,
  });
  return {
    wakeupBatch: {
      swarmRunId: effectiveRunId,
      member: memberWire,
      snapshotId: params.snapshotId,
      committedSeenSeq: parseSwarmBoardSeq(0),
      inflightTargetSeq: parseSwarmBoardSeq(1),
      messages: [],
      totalBodyBytes: 0,
    },
    committedSnapshot: {
      snapshotId: params.snapshotId,
      workspaceId: PROJECT_ID,
      goalId: parseGoalId(effectiveRunId),
      dagRevision: 1,
      nodeId: parseNodeId(effectiveRunId),
      assignmentId: parseAssignmentId(params.memberId),
      attempt: 2,
      activityId: params.activityId ?? ACTIVITY_ID,
      profileId: params.profileId,
      profileRevision: parseProfileRevision(1),
      resolvedEngine: params.engine,
      resolvedModel: params.modelId,
      resolvedReasoning: params.effect,
      rolePromptDigestHex: null,
      worktreePath: params.worktreePath,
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
        snapshotId: params.snapshotId,
        workspaceId: PROJECT_ID,
        goalId: parseGoalId(effectiveRunId),
        dagRevision: 1,
        nodeId: parseNodeId(effectiveRunId),
        assignmentId: parseAssignmentId(params.memberId),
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
  };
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
    const members = new Map<
      string,
      { readonly memberId: string; readonly rosterName: string; readonly roleKind: 'COORDINATOR' | 'WORKER' | 'VERIFIER' }
    >();
    const wave1Gate = createDeferred();
    const outcomes: Array<{
      readonly rosterName: string;
      readonly status: string;
      readonly detail?: string | undefined;
    }> = [];
    let rejectWave1With400 = false;

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const method = init?.method ?? 'GET';
        const rawBody = typeof init?.body === 'string' ? init.body : '';

        if (url.endsWith('/forges/activities/list')) {
          return Promise.resolve(
            jsonResponse({
              forge_api: 1,
              request_id: REQUEST_ID,
              ok: true,
              result: {
                scope: { workspace_id: PROJECT_ID, workspace_revision: 1, locator: FORGE_LOCATOR },
                activities: [],
              },
            }),
          );
        }
        if (url.endsWith('/diagnostics/console/cli')) {
          return Promise.resolve(jsonResponse(makeCliSettingsWire()));
        }
        if (url.endsWith('/orchestrations/profiles?limit=64')) {
          return Promise.resolve(jsonResponse([makeProfileWire('codex', 'gpt-6.2-astra', 'high')]));
        }
        if (url.endsWith(`/diagnostics/console/workspaces/${PROJECT_ID}/swarms/launch`) && method === 'POST') {
          const rec = parseJsonRecord(rawBody);
          const worktree = readStr(rec, 'workspaceHostPath');
          recordedWorktreePaths.push(worktree);
          if (rejectWave1With400) {
            return Promise.resolve(
              jsonResponse(
                { code: 'INVALID_INPUT', message: 'worktreePath must be absolute' },
                400,
              ),
            );
          }
          const coordId = parseSwarmMemberId('11111111-1111-4111-8111-111111111101');
          const w1Id = parseSwarmMemberId('11111111-1111-4111-8111-111111111102');
          const w2Id = parseSwarmMemberId('11111111-1111-4111-8111-111111111103');
          const verId = parseSwarmMemberId('11111111-1111-4111-8111-111111111104');
          members.set(coordId, { memberId: coordId, rosterName: 'coordinator', roleKind: 'COORDINATOR' });
          members.set(w1Id, { memberId: w1Id, rosterName: 'worker-1', roleKind: 'WORKER' });
          members.set(w2Id, { memberId: w2Id, rosterName: 'worker-2', roleKind: 'WORKER' });
          members.set(verId, { memberId: verId, rosterName: 'verifier-1', roleKind: 'VERIFIER' });
          dispatchOrder.push('coordinator');
          return Promise.resolve(
            jsonResponse(
              {
                run: {
                  swarmRunId: RUN_ID,
                  workspaceId: PROJECT_ID,
                  title: '3-Wave DAG test',
                  mode: { kind: 'STANDALONE', hybridTarget: null },
                  state: 'ACTIVE',
                  maxMembers: 4,
                  maxSpawnDepth: 0,
                  maxTotalTurns: 4,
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
                },
                mainChannel: {
                  channelId: CHANNEL_ID,
                  swarmRunId: RUN_ID,
                  workspaceId: PROJECT_ID,
                  name: 'main',
                  purpose: null,
                  createdByMemberId: null,
                  createdAtMs: 1_795_000_000_000,
                },
                members: Array.from(members.values()).map((m) =>
                  makeMemberWire({
                    memberId: m.memberId,
                    rosterName: m.rosterName,
                    roleKind: m.roleKind,
                    profileId: PROFILE_ID,
                    memberState: m.roleKind === 'COORDINATOR' ? 'WORKING' : 'WAITING',
                    activeSnapshotId:
                      m.roleKind === 'COORDINATOR' ? '77777777-7777-4777-8777-777777777701' : null,
                    attemptEpoch: m.roleKind === 'COORDINATOR' ? 1 : 0,
                    turnsUsed: 0,
                  }),
                ),
                driverStatus: 'RUNNING',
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
          return wave1Gate.promise.then(() => {
            dispatchOrder.push('worker-1', 'worker-2', 'verifier-1');
            return jsonResponse({
              run: {
                swarmRunId: RUN_ID,
                workspaceId: PROJECT_ID,
                title: '3-Wave DAG test',
                mode: { kind: 'STANDALONE', hybridTarget: null },
                state: 'SETTLED',
                maxMembers: 4,
                maxSpawnDepth: 0,
                maxTotalTurns: 4,
                totalTurnsUsed: 4,
                requiredVerifierQuorum: 1,
                allowWorkerAllMention: false,
                baselineCommitOid: 'a'.repeat(40),
                baselineTreeBlake3Hex: 'b'.repeat(64),
                convergedCommitOid: null,
                convergedTreeBlake3Hex: null,
                convergedDiffDigestHex: null,
                stallNudgeCount: 0,
                settlementRequestId: null,
                revision: 2,
                createdAtMs: 1_795_000_000_000,
                updatedAtMs: 1_795_000_001_000,
                replayed: false,
              },
              channels: [],
              members: Array.from(members.values()).map((m) =>
                makeMemberWire({
                  memberId: m.memberId,
                  rosterName: m.rosterName,
                  roleKind: m.roleKind,
                  profileId: PROFILE_ID,
                  memberState: 'WAITING',
                  activeSnapshotId: null,
                  attemptEpoch: 1,
                  turnsUsed: 1,
                }),
              ),
              subscriptions: [],
              pendingDoorbells: [],
              verificationPanel: null,
              verdicts: [],
              driverStatus: 'IDLE',
              terminalDisposition: 'DELIVERED',
            });
          });
        }
        if (url.endsWith(`/orchestrations/workspaces/${PROJECT_ID}/swarms`) && method === 'POST') {
          return Promise.resolve(
            jsonResponse({
              run: {
                swarmRunId: RUN_ID,
                workspaceId: PROJECT_ID,
                title: '3-Wave DAG test',
                mode: { kind: 'STANDALONE', hybridTarget: null },
                state: 'ACTIVE',
                maxMembers: 4,
                maxSpawnDepth: 0,
                maxTotalTurns: 4,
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
              },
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
          const rec = parseJsonRecord(rawBody);
          const memberId = parseSwarmMemberId(readStr(rec, 'memberId'));
          const rosterName = readStr(rec, 'rosterName');
          const rawRole = readStr(rec, 'roleKind');
          const roleKind: 'COORDINATOR' | 'WORKER' | 'VERIFIER' =
            rawRole === 'coordinator' ? 'COORDINATOR' : rawRole === 'verifier' ? 'VERIFIER' : 'WORKER';
          members.set(memberId, { memberId, rosterName, roleKind });
          return Promise.resolve(
            jsonResponse(
              makeMemberWire({
                memberId,
                rosterName,
                roleKind,
                profileId: PROFILE_ID,
                memberState: 'WAITING',
                activeSnapshotId: null,
                attemptEpoch: 0,
                turnsUsed: 0,
              }),
            ),
          );
        }
        if (url.endsWith(`/swarms/${RUN_ID}/messages`) && method === 'POST') {
          const rec = parseJsonRecord(rawBody);
          return Promise.resolve(
            jsonResponse({
              message: {
                messageId: parseSwarmMessageId(readStr(rec, 'messageId')),
                workspaceId: PROJECT_ID,
                sequence: parseSwarmBoardSeq(1),
                swarmRunId: RUN_ID,
                channelId: CHANNEL_ID,
                channelName: 'main',
                authorMemberId: null,
                authorRosterName: 'operator',
                authorEpoch: null,
                body: readStr(rec, 'body'),
                submittedAtMs: 1_795_000_000_000,
              },
              wokenMemberIds: Array.from(members.keys()),
              coalescedDoorbellMemberIds: [],
              replayed: false,
            }),
          );
        }
        if (url.endsWith('/turns/dispatch') && method === 'POST') {
          const rec = parseJsonRecord(rawBody);
          const worktree = readStr(rec, 'defaultWorktreePath');
          recordedWorktreePaths.push(worktree);
          const memberId = url.split('/').at(-3) ?? '';
          const member = members.get(memberId);
          if (member === undefined) {
            return Promise.resolve(jsonResponse({ code: 'NOT_FOUND', message: 'Missing member' }, 404));
          }
          dispatchOrder.push(member.rosterName);
          if (rejectWave1With400 && member.roleKind === 'COORDINATOR') {
            return Promise.resolve(
              jsonResponse(
                { code: 'INVALID_INPUT', message: 'worktreePath must be absolute' },
                400,
              ),
            );
          }
          if (member.roleKind === 'COORDINATOR') {
            return wave1Gate.promise.then(() =>
              jsonResponse(
                makeDispatchReceiptWire({
                  memberId,
                  rosterName: member.rosterName,
                  roleKind: member.roleKind,
                  profileId: PROFILE_ID,
                  snapshotId: readStr(rec, 'snapshotId'),
                  activityId: readStr(rec, 'activityId') || ACTIVITY_ID,
                  engine: 'codex',
                  modelId: 'gpt-6.2-astra',
                  effect: 'high',
                  worktreePath: worktree,
                }),
              ),
            );
          }
          return Promise.resolve(
            jsonResponse(
              makeDispatchReceiptWire({
                memberId,
                rosterName: member.rosterName,
                roleKind: member.roleKind,
                profileId: PROFILE_ID,
                snapshotId: readStr(rec, 'snapshotId'),
                activityId: readStr(rec, 'activityId') || ACTIVITY_ID,
                engine: 'codex',
                modelId: 'gpt-6.2-astra',
                effect: 'high',
                worktreePath: worktree,
              }),
            ),
          );
        }
        return Promise.resolve(jsonResponse({}, 404));
      },
    });

    const controller = new AbortController();
    const runPromise = runComposerSwarm({
      client,
      scope,
      registeredScope,
      mode: { kind: 'STANDALONE', hybridTarget: null },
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
        onOutcome: (member, status, detail) => {
          outcomes.push({ rosterName: member.rosterName, status, detail });
        },
      },
      signal: controller.signal,
    });

    // While Wave 1 (coordinator) is still gated, Wave 2 & Wave 3 MUST NOT have dispatched yet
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

    // Now simulate launch failing with HTTP 400 INVALID_INPUT -> rejects cleanly with message
    rejectWave1With400 = true;
    dispatchOrder.length = 0;
    outcomes.length = 0;
    members.clear();
    await expect(
      runComposerSwarm({
        client,
        scope,
        registeredScope,
        mode: { kind: 'STANDALONE', hybridTarget: null },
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
          onOutcome: (member, status, detail) => {
            outcomes.push({ rosterName: member.rosterName, status, detail });
          },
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
        readonly profileId: string;
        activeSnapshotId: string | null;
        turnsUsed: number;
      }
    >();
    const profileMap = new Map<string, { readonly cliEngine: 'codex' | 'agy'; readonly modelId: string; readonly effect: string }>();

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
      if (url.endsWith(`/diagnostics/console/projects/${PROJECT_ID}/ensure-scope`) && method === 'POST') {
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
      if (url.endsWith('/diagnostics/console/discussions')) {
        return Promise.resolve(jsonResponse({ sessions: [] }));
      }
      if (url.endsWith('/diagnostics/console/discussion/personas')) {
        return Promise.resolve(jsonResponse({ personas: [] }));
      }
      if (url.includes('/diagnostics/console/discussion/harness')) {
        return Promise.resolve(jsonResponse({}, 404));
      }
      if (url.endsWith('/diagnostics/console/cli')) {
        return Promise.resolve(jsonResponse(makeCliSettingsWire()));
      }
      if (url.endsWith('/orchestrations/profiles?limit=64')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url.endsWith('/orchestrations/profiles') && method === 'POST') {
        const rec = parseJsonRecord(rawBody);
        const pref = parseJsonRecord(JSON.stringify(rec.executionPreference ?? {}));
        const model = readStr(rec, 'preferredModel') || 'gpt-6.2-astra';
        const effect = readStr(rec, 'preferredReasoning') || 'high';
        const cliEngine = readStr(pref, 'cliEngine') === 'agy' ? 'agy' : 'codex';
        const newProfileId = parseProfileId(
          `55555555-5555-4555-8555-${String(profileMap.size + 1).padStart(12, '0')}`,
        );
        profileMap.set(newProfileId, { cliEngine, modelId: model, effect });
        return Promise.resolve(
          jsonResponse({
            profile: makeProfileWire(cliEngine, model, effect, newProfileId),
            created: true,
          }),
        );
      }
      if (url.endsWith('/forges/activities/list')) {
        return Promise.resolve(
          jsonResponse({
            forge_api: 1,
            request_id: REQUEST_ID,
            ok: true,
            result: {
              scope: { workspace_id: PROJECT_ID, workspace_revision: 1, locator: FORGE_LOCATOR },
              activities: [],
            },
          }),
        );
      }
      if (url.endsWith(`/diagnostics/console/workspaces/${PROJECT_ID}/swarms/launch`) && method === 'POST') {
        const rec = parseJsonRecord(rawBody);
        dispatchWorktrees.push(readStr(rec, 'workspaceHostPath'));
        const coordId = parseSwarmMemberId('11111111-1111-4111-8111-111111111201');
        const w1Id = parseSwarmMemberId('11111111-1111-4111-8111-111111111202');
        const w2Id = parseSwarmMemberId('11111111-1111-4111-8111-111111111203');
        const verId = parseSwarmMemberId('11111111-1111-4111-8111-111111111204');
        const coordSnap = '77777777-7777-4777-8777-777777777201';
        const w1Snap = '77777777-7777-4777-8777-777777777202';
        const w2Snap = '77777777-7777-4777-8777-777777777203';
        const verSnap = '77777777-7777-4777-8777-777777777204';
        createdMembers.set(coordId, { memberId: coordId, rosterName: 'coordinator', roleKind: 'COORDINATOR', profileId: PROFILE_ID, activeSnapshotId: coordSnap, turnsUsed: 0 });
        createdMembers.set(w1Id, { memberId: w1Id, rosterName: 'worker-1', roleKind: 'WORKER', profileId: PROFILE_ID, activeSnapshotId: null, turnsUsed: 0 });
        createdMembers.set(w2Id, { memberId: w2Id, rosterName: 'worker-2', roleKind: 'WORKER', profileId: PROFILE_ID, activeSnapshotId: null, turnsUsed: 0 });
        createdMembers.set(verId, { memberId: verId, rosterName: 'verifier-1', roleKind: 'VERIFIER', profileId: PROFILE_ID, activeSnapshotId: null, turnsUsed: 0 });
        void wave1Gate.promise.then(() => {
          const c = createdMembers.get(coordId);
          const w1 = createdMembers.get(w1Id);
          const w2 = createdMembers.get(w2Id);
          if (c) c.turnsUsed = 1;
          if (w1) w1.activeSnapshotId = w1Snap;
          if (w2) w2.activeSnapshotId = w2Snap;
        });
        void wave2Gate.promise.then(() => {
          const w1 = createdMembers.get(w1Id);
          const w2 = createdMembers.get(w2Id);
          const v = createdMembers.get(verId);
          if (w1) w1.turnsUsed = 1;
          if (w2) w2.turnsUsed = 1;
          if (v) {
            v.activeSnapshotId = verSnap;
            v.turnsUsed = 1;
          }
        });
        return Promise.resolve(
          jsonResponse(
            {
              run: {
                swarmRunId: RUN_ID,
                workspaceId: PROJECT_ID,
                title: 'Live 3-Wave DAG Studio Verification',
                mode: { kind: 'STANDALONE', hybridTarget: null },
                state: 'ACTIVE',
                maxMembers: 4,
                maxSpawnDepth: 0,
                maxTotalTurns: 4,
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
              },
              mainChannel: {
                channelId: CHANNEL_ID,
                swarmRunId: RUN_ID,
                workspaceId: PROJECT_ID,
                name: 'main',
                purpose: null,
                createdByMemberId: null,
                createdAtMs: 1_795_000_000_000,
              },
              members: Array.from(createdMembers.values()).map((m) =>
                makeMemberWire({
                  memberId: m.memberId,
                  rosterName: m.rosterName,
                  roleKind: m.roleKind,
                  profileId: m.profileId,
                  memberState: m.roleKind === 'COORDINATOR' ? 'WORKING' : 'WAITING',
                  activeSnapshotId: m.activeSnapshotId,
                  attemptEpoch: m.activeSnapshotId !== null ? 2 : 0,
                  turnsUsed: m.turnsUsed,
                }),
              ),
              driverStatus: 'RUNNING',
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
      if (url.endsWith(`/orchestrations/workspaces/${PROJECT_ID}/swarms`) && method === 'POST') {
        return Promise.resolve(
          jsonResponse({
            run: {
              swarmRunId: RUN_ID,
              workspaceId: PROJECT_ID,
              title: 'Live 3-Wave DAG Studio Verification',
              mode: { kind: 'STANDALONE', hybridTarget: null },
              state: 'ACTIVE',
              maxMembers: 4,
              maxSpawnDepth: 0,
              maxTotalTurns: 4,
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
            },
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
        const rec = parseJsonRecord(rawBody);
        const identity = parseJsonRecord(JSON.stringify(rec.identity ?? {}));
        const memberId = parseSwarmMemberId(readStr(rec, 'memberId'));
        const rosterName = readStr(rec, 'rosterName');
        const rawRole = readStr(rec, 'roleKind');
        const roleKind: 'COORDINATOR' | 'WORKER' | 'VERIFIER' =
          rawRole === 'coordinator' ? 'COORDINATOR' : rawRole === 'verifier' ? 'VERIFIER' : 'WORKER';
        const profileId = readStr(identity, 'profileId') || PROFILE_ID;
        createdMembers.set(memberId, {
          memberId,
          rosterName,
          roleKind,
          profileId,
          activeSnapshotId: null,
          turnsUsed: 0,
        });
        return Promise.resolve(
          jsonResponse(
            makeMemberWire({
              memberId,
              rosterName,
              roleKind,
              profileId,
              memberState: 'WAITING',
              activeSnapshotId: null,
              attemptEpoch: 0,
              turnsUsed: 0,
            }),
          ),
        );
      }
      if (url.endsWith(`/swarms/${RUN_ID}/messages`) && method === 'POST') {
        const rec = parseJsonRecord(rawBody);
        return Promise.resolve(
          jsonResponse({
            message: {
              messageId: parseSwarmMessageId(readStr(rec, 'messageId')),
              workspaceId: PROJECT_ID,
              sequence: parseSwarmBoardSeq(1),
              swarmRunId: RUN_ID,
              channelId: CHANNEL_ID,
              channelName: 'main',
              authorMemberId: null,
              authorRosterName: 'operator',
              authorEpoch: null,
              body: readStr(rec, 'body'),
              submittedAtMs: 1_795_000_000_000,
            },
            wokenMemberIds: Array.from(createdMembers.keys()),
            coalescedDoorbellMemberIds: [],
            replayed: false,
          }),
        );
      }
      if (url.endsWith(`/swarms/${RUN_ID}`) && method === 'GET') {
        const completedCount = Array.from(createdMembers.values()).filter((m) => m.turnsUsed > 0).length;
        const allSettled = createdMembers.size === 4 && completedCount === 4;
        return Promise.resolve(
          jsonResponse({
            run: {
              swarmRunId: RUN_ID,
              workspaceId: PROJECT_ID,
              title: 'Live 3-Wave DAG Studio Verification',
              mode: { kind: 'STANDALONE', hybridTarget: null },
              state: allSettled ? 'SETTLED' : 'ACTIVE',
              maxMembers: 4,
              maxSpawnDepth: 0,
              maxTotalTurns: 4,
              totalTurnsUsed: completedCount,
              requiredVerifierQuorum: 1,
              allowWorkerAllMention: false,
              baselineCommitOid: 'a'.repeat(40),
              baselineTreeBlake3Hex: 'b'.repeat(64),
              convergedCommitOid: null,
              convergedTreeBlake3Hex: null,
              convergedDiffDigestHex: null,
              stallNudgeCount: 0,
              settlementRequestId: null,
              revision: allSettled ? 3 : 2,
              createdAtMs: 1_795_000_000_000,
              updatedAtMs: 1_795_000_001_000,
              replayed: false,
            },
            channels: [],
            members: Array.from(createdMembers.values()).map((m) =>
              makeMemberWire({
                memberId: m.memberId,
                rosterName: m.rosterName,
                roleKind: m.roleKind,
                profileId: m.profileId,
                memberState: m.activeSnapshotId !== null && m.turnsUsed === 0 ? 'WORKING' : 'WAITING',
                activeSnapshotId: m.turnsUsed === 0 ? m.activeSnapshotId : null,
                latestSnapshotId: m.activeSnapshotId,
                attemptEpoch: m.activeSnapshotId !== null ? 2 : 0,
                turnsUsed: m.turnsUsed,
              }),
            ),
            subscriptions: [],
            pendingDoorbells: [],
            verificationPanel: null,
            verdicts: [],
            driverStatus: allSettled ? 'IDLE' : 'RUNNING',
            ...(allSettled ? { terminalDisposition: 'DELIVERED' } : {}),
          }),
        );
      }
      if (url.endsWith(`/swarms/${RUN_ID}/messages?limit=128`) && method === 'GET') {
        return Promise.resolve(jsonResponse({ messages: [], nextAfterSequence: null, hasMore: false }));
      }
      if (url.endsWith('/turns/dispatch') && method === 'POST') {
        const rec = parseJsonRecord(rawBody);
        const worktree = readStr(rec, 'defaultWorktreePath');
        dispatchWorktrees.push(worktree);
        const snapshotId = readStr(rec, 'snapshotId');
        const activityId = readStr(rec, 'activityId') || ACTIVITY_ID;
        const memberId = url.split('/').at(-3) ?? '';
        const member = createdMembers.get(memberId);
        if (member === undefined) {
          return Promise.resolve(jsonResponse({}, 404));
        }
        member.activeSnapshotId = snapshotId;
        const prof = profileMap.get(member.profileId) ?? {
          cliEngine: 'codex' as const,
          modelId: 'gpt-6.2-astra',
          effect: 'high',
        };
        const buildReceipt = (): Response => {
          member.turnsUsed = 1;
          return jsonResponse(
            makeDispatchReceiptWire({
              memberId: member.memberId,
              rosterName: member.rosterName,
              roleKind: member.roleKind,
              profileId: member.profileId,
              snapshotId,
              activityId,
              engine: prof.cliEngine,
              modelId: prof.modelId,
              effect: prof.effect,
              worktreePath: worktree,
            }),
          );
        };
        if (member.roleKind === 'COORDINATOR') {
          return wave1Gate.promise.then(buildReceipt);
        }
        if (member.roleKind === 'WORKER') {
          return wave2Gate.promise.then(buildReceipt);
        }
        return Promise.resolve(buildReceipt());
      }
      if (url.includes('/execution-snapshots/') && url.includes('/output-stream')) {
        const snapshotId = url.split('/execution-snapshots/')[1]?.split('/')[0] ?? '';
        const matched = Array.from(createdMembers.values()).find(
          (m) => m.activeSnapshotId === snapshotId,
        );
        const text = `CLI output from @${matched?.rosterName ?? 'agent'}`;
        return Promise.resolve(
          makeSseResponse([
            `event: snapshot_prefix\ndata: ${JSON.stringify({
              snapshotId,
              workspaceId: PROJECT_ID,
              offset: new TextEncoder().encode(text).byteLength,
              text,
              status: 'EXITED',
            })}\n\n`,
            `event: completed\ndata: ${JSON.stringify({
              snapshotId,
              totalBytes: new TextEncoder().encode(text).byteLength,
              status: 'EXITED',
              exitCode: 0,
            })}\n\n`,
          ]),
        );
      }
      if (url.endsWith('/diagnostics/console/notifications')) {
        return Promise.resolve(jsonResponse({ redisConnected: false, channel: 'none', retentionDays: 3, items: [] }));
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
        initialCenterView="empty"
      />,
    );

    const sidebar = screen.getByLabelText('프로젝트와 최근 스레드');
    await waitFor(() => {
      expect(within(sidebar).getByRole('button', { name: 'herterarchy' })).toBeTruthy();
    });

    // Switch FloatingComposer to DAG mode with 4 agents (1 Coordinator, 2 Workers, 1 Verifier) and submit
    await user.click(screen.getByRole('button', { name: 'DAG 모드' }));
    await user.click(screen.getByTestId('agent-count-option-4'));
    await user.selectOptions(screen.getByTestId<HTMLSelectElement>('composer-slot-role-3'), 'WORKER');
    await user.selectOptions(screen.getByTestId<HTMLSelectElement>('composer-slot-role-4'), 'VERIFIER');
    await user.type(screen.getByLabelText('프롬프트 입력'), '3-Wave DAG live verification');
    await user.click(screen.getByRole('button', { name: '보내기' }));

    const studio = await screen.findByTestId('dag-studio-canvas-view');
    expect(studio.textContent).not.toContain('표시할 DAG 노드가 없습니다');
    // Duplicate FloatingComposer / "DAG 실행 흐름 예시" box is NOT rendered underneath DagStudioCanvasView
    expect(screen.queryByRole('figure', { name: 'DAG 실행 흐름 예시' })).toBeNull();
    expect(screen.queryByLabelText('프롬프트 입력')).toBeNull();

    // All 4 3-Wave nodes are rendered in the SVG pipeline
    await waitFor(() => {
      expect(createdMembers.size).toBe(4);
    });
    const allCreated = Array.from(createdMembers.values());
    const coord = allCreated.find((m) => m.roleKind === 'COORDINATOR');
    const workers = allCreated.filter((m) => m.roleKind === 'WORKER');
    const verifier = allCreated.find((m) => m.roleKind === 'VERIFIER');
    const worker1 = workers[0];
    const worker2 = workers[1];
    expect(coord).toBeDefined();
    expect(worker1).toBeDefined();
    expect(worker2).toBeDefined();
    expect(verifier).toBeDefined();
    if (!coord || !worker1 || !worker2 || !verifier) {
      throw new Error('Missing expected 3-Wave members');
    }

    await waitFor(() => {
      expect(within(studio).getByTestId(`dag-studio-node-${coord.memberId}`)).toBeTruthy();
      expect(within(studio).getByTestId(`dag-studio-node-${worker1.memberId}`)).toBeTruthy();
      expect(within(studio).getByTestId(`dag-studio-node-${worker2.memberId}`)).toBeTruthy();
      expect(within(studio).getByTestId(`dag-studio-node-${verifier.memberId}`)).toBeTruthy();
    });

    // Initial Wave 1 pending/running while Wave 2 & 3 stay pending
    expect(
      within(studio).getByTestId(`dag-studio-node-${worker1.memberId}`).getAttribute('data-node-status'),
    ).toBe('pending');
    expect(
      within(studio).getByTestId(`dag-studio-node-${verifier.memberId}`).getAttribute('data-node-status'),
    ).toBe('pending');

    // Complete Wave 1 -> Wave 2 starts -> complete Wave 2 -> Wave 3 completes
    wave1Gate.resolve();
    await waitFor(() => {
      expect(
        within(studio).getByTestId(`dag-studio-node-${coord.memberId}`).getAttribute('data-node-status'),
      ).toBe('verified');
    });

    wave2Gate.resolve();
    await waitFor(() => {
      expect(
        within(studio).getByTestId(`dag-studio-node-${verifier.memberId}`).getAttribute('data-node-status'),
      ).toBe('verified');
    });

    // Absolute hostPath was forwarded on launchSwarmRun
    expect(dispatchWorktrees).toEqual([HOST_PATH]);

    // KPI cards reflect 4 / 4 Verified & SETTLED
    expect(within(studio).getByTestId('dag-card-verified-nodes').textContent).toContain('4 / 4');
    expect(within(studio).getByTestId('dag-canonical-settlement-badge').textContent).toContain('원본 반영 완료');

    // Clicking a node in DagStudioCanvasView keeps DagStudio open and displays its CLI output stream
    await user.click(within(studio).getByTestId(`dag-studio-node-${coord.memberId}`));
    expect(screen.getByTestId('dag-studio-canvas-view')).toBeTruthy();
    await waitFor(() => {
      expect(within(studio).getByTestId('dag-agent-execution-screen').textContent).toContain(
        'CLI output from @coordinator',
      );
    });
  });

  it('opens DagStudioCanvasView with 3-Wave DAG nodes and member snapshot stream when clicking a persisted child DAG branch in ProjectSidebar', async () => {
    const user = userEvent.setup();
    const DISCUSSION_ID = 'disc-parent-3wave';
    const COORD_ID = parseSwarmMemberId('11111111-1111-4111-8111-111111111111');
    const WORKER_1_ID = parseSwarmMemberId('22222222-2222-4222-8222-222222222221');
    const WORKER_2_ID = parseSwarmMemberId('22222222-2222-4222-8222-222222222223');
    const VERIFIER_ID = parseSwarmMemberId('33333333-3333-4333-8333-333333333331');
    const SNAP_COORD = '77777777-7777-4777-8777-777777777771';
    const SNAP_W1 = '77777777-7777-4777-8777-777777777772';

    const membersWire = [
      makeMemberWire({
        memberId: COORD_ID,
        rosterName: 'coordinator',
        roleKind: 'COORDINATOR',
        profileId: PROFILE_ID,
        memberState: 'WAITING',
        activeSnapshotId: SNAP_COORD,
        attemptEpoch: 2,
        turnsUsed: 1,
      }),
      makeMemberWire({
        memberId: WORKER_1_ID,
        rosterName: 'worker-1',
        roleKind: 'WORKER',
        profileId: PROFILE_ID,
        memberState: 'WAITING',
        activeSnapshotId: SNAP_W1,
        attemptEpoch: 2,
        turnsUsed: 1,
      }),
      makeMemberWire({
        memberId: WORKER_2_ID,
        rosterName: 'worker-2',
        roleKind: 'WORKER',
        profileId: PROFILE_ID,
        memberState: 'WAITING',
        activeSnapshotId: null,
        attemptEpoch: 0,
        turnsUsed: 1,
      }),
      makeMemberWire({
        memberId: VERIFIER_ID,
        rosterName: 'verifier-1',
        roleKind: 'VERIFIER',
        profileId: PROFILE_ID,
        memberState: 'WAITING',
        activeSnapshotId: null,
        attemptEpoch: 0,
        turnsUsed: 1,
      }),
    ];

    const runWire = {
      swarmRunId: RUN_ID,
      workspaceId: PROJECT_ID,
      title: '3-Wave 자식 DAG 브랜치 실행',
      mode: { kind: 'STANDALONE', hybridTarget: null },
      state: 'SETTLED',
      maxMembers: 4,
      maxSpawnDepth: 0,
      maxTotalTurns: 4,
      totalTurnsUsed: 4,
      requiredVerifierQuorum: 1,
      allowWorkerAllMention: false,
      baselineCommitOid: 'a'.repeat(40),
      baselineTreeBlake3Hex: 'b'.repeat(64),
      convergedCommitOid: null,
      convergedTreeBlake3Hex: null,
      convergedDiffDigestHex: null,
      stallNudgeCount: 0,
      settlementRequestId: null,
      revision: 3,
      createdAtMs: 1_795_000_000_000,
      updatedAtMs: 1_795_000_010_000,
      replayed: false,
    };

    const reloadFetch: typeof fetch = vi.fn<typeof fetch>((input, init) => {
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
        return Promise.resolve(
          jsonResponse([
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
          ]),
        );
      }
      if (url.endsWith('/diagnostics/console/item-metadata') && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            items: [
              {
                item_kind: 'swarm',
                item_id: RUN_ID,
                workspace_id: PROJECT_ID,
                custom_title: '3-Wave 자식 DAG 브랜치 실행',
                is_favorite: false,
                is_deleted: false,
                updated_at_ms: 1_795_000_002_000,
                parent_item_id: DISCUSSION_ID,
                execution_mode: 'dag',
              },
            ],
          }),
        );
      }
      if (url.endsWith('/diagnostics/console/discussions') && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            sessions: [
              {
                sessionId: DISCUSSION_ID,
                title: '부모 토론방',
                goal: '3-Wave DAG 검증',
                presetId: 'standard-debate',
                status: 'completed',
                workspaceId: PROJECT_ID,
                workspaceName: 'herterarchy',
                workspacePath: HOST_PATH,
                models: {
                  a: { id: 'gpt-6.2-sol', modelId: 'gpt-6.2-sol', provider: 'codex', effect: 'high', label: 'GPT 6.2 Sol' },
                  moderator: { id: 'gpt-6.2-sol', modelId: 'gpt-6.2-sol', provider: 'codex', effect: 'high', label: 'GPT 6.2 Sol' },
                  b: { id: 'gemini-4-carbon', modelId: 'gemini-4-carbon', provider: 'agy', effect: 'high', label: 'Gemini 4 Carbon' },
                },
                attachedSkills: [],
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
              },
            ],
          }),
        );
      }
      if (url.endsWith('/orchestrations/profiles?limit=64')) {
        return Promise.resolve(jsonResponse([makeProfileWire('codex', 'gpt-6.2-astra', 'high')]));
      }
      if (url.endsWith('/diagnostics/console/cli')) {
        return Promise.resolve(jsonResponse(makeCliSettingsWire()));
      }
      if (url.endsWith('/diagnostics/console/discussion/personas')) {
        return Promise.resolve(jsonResponse({ personas: [] }));
      }
      if (url.includes(`/orchestrations/workspaces/${PROJECT_ID}/swarms?`)) {
        return Promise.resolve(jsonResponse({ runs: [runWire] }));
      }
      if (url.endsWith(`/swarms/${RUN_ID}/messages?limit=128`)) {
        return Promise.resolve(
          jsonResponse({
            messages: [
              {
                messageId: parseSwarmMessageId('99999999-9999-4999-8999-999999999999'),
                workspaceId: PROJECT_ID,
                sequence: parseSwarmBoardSeq(1),
                swarmRunId: RUN_ID,
                channelId: CHANNEL_ID,
                channelName: 'main',
                authorMemberId: null,
                authorRosterName: 'operator',
                authorEpoch: null,
                body: '@all\ncoordinator: 설계 조율\nworker-1: 핵심 구현\nworker-2: 테스트 보강\nverifier-1: 최종 검증',
                submittedAtMs: 1_795_000_000_000,
              },
            ],
            nextAfterSequence: null,
            hasMore: false,
          }),
        );
      }
      if (url.endsWith(`/swarms/${RUN_ID}`)) {
        return Promise.resolve(
          jsonResponse({
            run: runWire,
            channels: [],
            members: membersWire,
            subscriptions: [],
            pendingDoorbells: [],
            verificationPanel: null,
            verdicts: [
              {
                verdictId: 'aaaaaaaa-1111-4111-8111-111111111111',
                requestId: REQUEST_ID,
                panelId: 'aaaaaaaa-2222-4222-8222-222222222222',
                swarmRunId: RUN_ID,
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
      if (url.endsWith('/forges/activities/list')) {
        return Promise.resolve(
          jsonResponse({
            forge_api: 1,
            request_id: REQUEST_ID,
            ok: true,
            result: {
              scope: { workspace_id: PROJECT_ID, workspace_revision: 1, locator: FORGE_LOCATOR },
              activities: [],
            },
          }),
        );
      }
      if (url.includes('/execution-snapshots/') && url.includes('/output-stream')) {
        const snapshotId = url.split('/execution-snapshots/')[1]?.split('/')[0] ?? '';
        const text =
          snapshotId === SNAP_W1
            ? 'Persisted output from @worker-1'
            : 'Persisted output from @coordinator';
        return Promise.resolve(
          makeSseResponse([
            `event: snapshot_prefix\ndata: ${JSON.stringify({
              snapshotId,
              workspaceId: PROJECT_ID,
              offset: new TextEncoder().encode(text).byteLength,
              text,
              status: 'EXITED',
            })}\n\n`,
            `event: completed\ndata: ${JSON.stringify({
              snapshotId,
              totalBytes: new TextEncoder().encode(text).byteLength,
              status: 'EXITED',
              exitCode: 0,
            })}\n\n`,
          ]),
        );
      }
      if (url.endsWith('/diagnostics/console/notifications')) {
        return Promise.resolve(jsonResponse({ redisConnected: false, channel: 'none', retentionDays: 3, items: [] }));
      }
      if (url.includes('/mixed/workspace-skills')) {
        return Promise.resolve(jsonResponse({ workspaceId: PROJECT_ID, skills: [], truncated: false }));
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: reloadFetch,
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
    const dagChildRow = await within(sidebar).findByTestId(
      `sidebar-project-thread-exec-${RUN_ID}`,
    );
    await user.click(
      within(dagChildRow).getByRole('button', { name: /3-Wave 자식 DAG 브랜치 실행/ }),
    );

    const studio = await screen.findByTestId('dag-studio-canvas-view');
    expect(studio.textContent).not.toContain('표시할 DAG 노드가 없습니다');
    expect(within(studio).getByTestId(`dag-studio-node-${COORD_ID}`)).toBeTruthy();
    expect(within(studio).getByTestId(`dag-studio-node-${WORKER_1_ID}`)).toBeTruthy();
    expect(within(studio).getByTestId(`dag-studio-node-${WORKER_2_ID}`)).toBeTruthy();
    expect(within(studio).getByTestId(`dag-studio-node-${VERIFIER_ID}`)).toBeTruthy();
    expect(within(studio).getByTestId('dag-card-verified-nodes').textContent).toContain('4 / 4');

    // Click @worker-1 node -> stays inside DagStudioCanvasView and binds its snapshot stream
    await user.click(within(studio).getByTestId(`dag-studio-node-${WORKER_1_ID}`));
    expect(screen.getByTestId('dag-studio-canvas-view')).toBeTruthy();
    await waitFor(() => {
      expect(within(studio).getByTestId('dag-agent-execution-screen').textContent).toContain(
        'Persisted output from @worker-1',
      );
    });
  });

  it('restarts a failed persisted mixed-model DAG run in-place without reverting to all-GPT or header title prompt', async () => {
    const user = userEvent.setup();
    const FAILED_RUN_ID = parseSwarmRunId('87f4c908-51b7-5b5b-9891-f7eb2e4f7317');
    const RESTARTED_RUN_ID = parseSwarmRunId('99f4c908-51b7-5b5b-9891-f7eb2e4f9999');
    const DISCUSSION_ID = 'disc-01a20898-180b-75e2-b353-72a511e80d0e';
    const COORD_ID = parseSwarmMemberId('f3a6c471-b3f1-461d-9041-5539f7e360b3');
    const WORKER_ID = parseSwarmMemberId('ef43c23f-3376-4511-856d-13c40c96c4c8');
    const VERIFIER_ID = parseSwarmMemberId('da78dc57-e75f-4612-990c-321a02530d52');
    const PROF_CARBON = parseProfileId('01a20b91-fa92-7d70-b684-027573f6915f');
    const PROF_NEON = parseProfileId('01a20b91-face-7eb2-8e0e-c2df4038561c');
    const PROF_ASTRA = parseProfileId('01a20b8f-b964-70d2-bcfa-58c940ae2271');
    const ORIGINAL_PLAN_PROMPT =
      '# 목표와 실행 범위\n\n작업 루트는 `/workspace/herterarchy`다.\n회차별 종료 커밋과 부재중 알림 복구를 검증한다.';

    const addedMembers: Array<{ readonly rosterName: string; readonly profileId: string }> = [];
    const postedBodies: string[] = [];
    const upsertedMeta: Array<Readonly<Record<string, unknown>>> = [];

    const profilesPayload = [
      makeProfileWire('agy', 'gemini-4-carbon', 'medium', PROF_CARBON),
      makeProfileWire('agy', 'gemini-4-neon', 'extra', PROF_NEON),
      makeProfileWire('codex', 'gpt-6.2-astra', 'high', PROF_ASTRA),
    ];

    const makeRunMemberWire = (
      swarmRunId: string,
      memberId: string,
      rosterName: string,
      roleKind: 'COORDINATOR' | 'WORKER' | 'VERIFIER',
      profileId: string,
      memberState: 'KILLED' | 'WAITING',
    ): unknown => ({
      memberId,
      swarmRunId,
      workspaceId: PROJECT_ID,
      rosterName,
      roleKind,
      parentMemberId: null,
      spawnDepth: 0,
      workspaceMode: roleKind === 'WORKER' ? 'SHARE' : 'INHERIT',
      worktreePath: null,
      memberState,
      identity: {
        profileId,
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
      createdAtMs: 1_795_490_446_109,
      updatedAtMs: 1_795_490_469_343,
    });

    const failedRunWire = {
      swarmRunId: FAILED_RUN_ID,
      workspaceId: PROJECT_ID,
      title: '# 목표와 실행 범위',
      mode: { kind: 'STANDALONE', hybridTarget: null },
      state: 'ABORTED',
      maxMembers: 3,
      maxSpawnDepth: 0,
      maxTotalTurns: 6,
      totalTurnsUsed: 2,
      requiredVerifierQuorum: 1,
      allowWorkerAllMention: false,
      baselineCommitOid: 'a'.repeat(40),
      baselineTreeBlake3Hex: 'b'.repeat(64),
      convergedCommitOid: null,
      convergedTreeBlake3Hex: null,
      convergedDiffDigestHex: null,
      stallNudgeCount: 0,
      settlementRequestId: null,
      revision: 2,
      createdAtMs: 1_795_490_446_109,
      updatedAtMs: 1_795_490_469_343,
      replayed: false,
    };

    const restartedRunWire = {
      ...failedRunWire,
      swarmRunId: RESTARTED_RUN_ID,
      state: 'ACTIVE',
      maxTotalTurns: 12,
      totalTurnsUsed: 0,
      revision: 1,
      createdAtMs: 1_795_494_500_000,
      updatedAtMs: 1_795_494_500_000,
    };

    const mainChannelWire = (swarmRunId: string): unknown => ({
      channelId: CHANNEL_ID,
      workspaceId: PROJECT_ID,
      swarmRunId,
      name: 'main',
      purpose: null,
      createdByMemberId: null,
      createdAtMs: 1_795_490_446_109,
    });

    const restartFetch: typeof fetch = vi.fn<typeof fetch>((input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? 'GET';
      const bodyStr = typeof init?.body === 'string' ? init.body : '';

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
        return Promise.resolve(
          jsonResponse({ forge_api: 1, request_id: REQUEST_ID, ok: true, result: { entries: [] } }),
        );
      }
      if (url.endsWith('/forges/activities/list')) {
        return Promise.resolve(
          jsonResponse({
            forge_api: 1,
            request_id: REQUEST_ID,
            ok: true,
            result: {
              scope: { workspace_id: PROJECT_ID, workspace_revision: 1, locator: FORGE_LOCATOR },
              activities: [],
            },
          }),
        );
      }
      if (url.endsWith('/orchestrations/workspaces/scopes')) {
        return Promise.resolve(
          jsonResponse([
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
          ]),
        );
      }
      if (url.endsWith('/diagnostics/console/cli')) {
        return Promise.resolve(jsonResponse(makeCliSettingsWire()));
      }
      if (url.endsWith('/diagnostics/console/discussion/personas')) {
        return Promise.resolve(jsonResponse({ personas: [] }));
      }
      if (url.endsWith('/diagnostics/console/item-metadata') && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            items: [
              {
                item_kind: 'swarm',
                item_id: FAILED_RUN_ID,
                workspace_id: PROJECT_ID,
                custom_title: '회차별 토론 종료 확정과 부재중 알림 복구',
                is_favorite: false,
                is_deleted: false,
                updated_at_ms: 1_795_490_446_109,
                parent_item_id: DISCUSSION_ID,
                execution_mode: 'dag',
              },
            ],
          }),
        );
      }
      if (url.endsWith('/diagnostics/console/item-metadata') && method === 'POST') {
        upsertedMeta.push(parseJsonRecord(bodyStr));
        return Promise.resolve(jsonResponse({ items: [] }));
      }
      if (url.endsWith('/diagnostics/console/discussions') && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            sessions: [
              {
                sessionId: DISCUSSION_ID,
                workspaceId: PROJECT_ID,
                workspaceName: 'herterarchy',
                workspacePath: HOST_PATH,
                goal: '회차별 토론 종료 확정',
                presetId: 'architecture',
                maxRounds: 2,
                enableWebSearch: false,
                models: {},
                attachedSkills: [],
                steps: [],
                turns: [],
                currentStepIndex: null,
                status: 'completed',
                stoppedByUser: false,
                roundCounter: 2,
                favorite: false,
                startedAtMs: 1_795_000_000_000,
                stepStartedAtMs: null,
                updatedAtMs: 1_795_000_001_000,
              },
            ],
          }),
        );
      }
      if (url.includes(`/diagnostics/console/discussions/${DISCUSSION_ID}`) && method === 'PATCH') {
        return Promise.resolve(
          jsonResponse({
            sessionId: DISCUSSION_ID,
            workspaceId: PROJECT_ID,
            workspaceName: 'herterarchy',
            workspacePath: HOST_PATH,
            goal: '회차별 토론 종료 확정',
            presetId: 'architecture',
            maxRounds: 2,
            enableWebSearch: false,
            models: {},
            attachedSkills: [],
            steps: [],
            turns: [],
            currentStepIndex: null,
            status: 'completed',
            stoppedByUser: false,
            roundCounter: 2,
            favorite: false,
            startedAtMs: 1_795_000_000_000,
            stepStartedAtMs: null,
            updatedAtMs: 1_795_000_002_000,
          }),
        );
      }
      if (url.includes('/orchestrations/profiles')) {
        return Promise.resolve(jsonResponse(profilesPayload));
      }
      if (url.includes(`/orchestrations/workspaces/${PROJECT_ID}/swarms?`) && method === 'GET') {
        return Promise.resolve(jsonResponse({ runs: [failedRunWire] }));
      }
      if (url.endsWith(`/swarms/${FAILED_RUN_ID}`) && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            run: failedRunWire,
            channels: [],
            members: [
              makeRunMemberWire(FAILED_RUN_ID, COORD_ID, 'coordinator', 'COORDINATOR', PROF_CARBON, 'KILLED'),
              makeRunMemberWire(FAILED_RUN_ID, WORKER_ID, 'worker-1', 'WORKER', PROF_NEON, 'KILLED'),
              makeRunMemberWire(FAILED_RUN_ID, VERIFIER_ID, 'verifier-1', 'VERIFIER', PROF_ASTRA, 'KILLED'),
            ],
            subscriptions: [],
            pendingDoorbells: [],
            verificationPanel: null,
            verdicts: [],
          }),
        );
      }
      if (url.includes(`/swarms/${FAILED_RUN_ID}/messages`) && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            messages: [
              {
                messageId: parseSwarmMessageId('77777777-7777-4777-8777-777777777777'),
                workspaceId: PROJECT_ID,
                swarmRunId: FAILED_RUN_ID,
                channelId: CHANNEL_ID,
                channelName: 'main',
                sequence: parseSwarmBoardSeq(1),
                authorMemberId: null,
                authorRosterName: 'operator',
                authorEpoch: null,
                body: `@all\ncoordinator: Decompose task waves/slices, enforce disjoint write_files, and gate settlement.\nworker-1: Execute isolated slice\nverifier-1: Independently verify GateProof\nReturn your findings as your CLI response.\n\n${ORIGINAL_PLAN_PROMPT}`,
                submittedAtMs: 1_795_490_446_200,
              },
            ],
            nextAfterSequence: null,
            hasMore: false,
          }),
        );
      }
      if (url.endsWith(`/swarms/${RESTARTED_RUN_ID}`) && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            run: restartedRunWire,
            channels: [],
            members: [],
            subscriptions: [],
            pendingDoorbells: [],
            verificationPanel: null,
            verdicts: [],
          }),
        );
      }
      if (url.includes(`/swarms/${RESTARTED_RUN_ID}/messages`) && method === 'GET') {
        return Promise.resolve(
          jsonResponse({ messages: [], nextAfterSequence: null, hasMore: false }),
        );
      }
      if (url.endsWith(`/diagnostics/console/workspaces/${PROJECT_ID}/swarms/launch`) && method === 'POST') {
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
          jsonResponse(
            {
              run: { ...restartedRunWire, state: 'SETTLED' },
              mainChannel: mainChannelWire(RESTARTED_RUN_ID),
              members: [
                makeRunMemberWire(RESTARTED_RUN_ID, COORD_ID, 'coordinator', 'COORDINATOR', PROF_CARBON, 'WAITING'),
                makeRunMemberWire(RESTARTED_RUN_ID, WORKER_ID, 'worker-1', 'WORKER', PROF_NEON, 'WAITING'),
                makeRunMemberWire(RESTARTED_RUN_ID, VERIFIER_ID, 'verifier-1', 'VERIFIER', PROF_ASTRA, 'WAITING'),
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
      if (url.endsWith(`/orchestrations/workspaces/${PROJECT_ID}/swarms`) && method === 'POST') {
        return Promise.resolve(
          jsonResponse(
            {
              run: restartedRunWire,
              mainChannel: mainChannelWire(RESTARTED_RUN_ID),
              replayed: false,
            },
            201,
          ),
        );
      }
      if (url.endsWith(`/swarms/${RESTARTED_RUN_ID}/members`) && method === 'POST') {
        const rec = parseJsonRecord(bodyStr);
        const identityRec =
          typeof rec.identity === 'object' && rec.identity !== null && !Array.isArray(rec.identity)
            ? Object.fromEntries(Object.entries(rec.identity))
            : {};
        const memberId = readStr(rec, 'memberId');
        const rosterName = readStr(rec, 'rosterName');
        const roleKindRaw = readStr(rec, 'roleKind').toUpperCase();
        const roleKind: 'COORDINATOR' | 'WORKER' | 'VERIFIER' =
          roleKindRaw === 'COORDINATOR'
            ? 'COORDINATOR'
            : roleKindRaw === 'VERIFIER'
              ? 'VERIFIER'
              : 'WORKER';
        const profileId = readStr(identityRec, 'profileId');
        addedMembers.push({ rosterName, profileId });
        return Promise.resolve(
          jsonResponse(
            makeRunMemberWire(
              RESTARTED_RUN_ID,
              memberId,
              rosterName,
              roleKind,
              profileId,
              'WAITING',
            ),
            201,
          ),
        );
      }
      if (url.endsWith(`/swarms/${RESTARTED_RUN_ID}/messages`) && method === 'POST') {
        const rec = parseJsonRecord(bodyStr);
        const body = readStr(rec, 'body');
        postedBodies.push(body);
        return Promise.resolve(
          jsonResponse(
            {
              message: {
                messageId: parseSwarmMessageId('77777777-7777-4777-8777-777777777788'),
                workspaceId: PROJECT_ID,
                swarmRunId: RESTARTED_RUN_ID,
                channelId: CHANNEL_ID,
                channelName: 'main',
                sequence: parseSwarmBoardSeq(1),
                authorMemberId: null,
                authorRosterName: 'operator',
                authorEpoch: null,
                body,
                submittedAtMs: 1_795_494_500_100,
              },
              wokenMemberIds: [],
              coalescedDoorbellMemberIds: [],
              replayed: false,
            },
            201,
          ),
        );
      }
      if (url.endsWith('/forges/dags/current')) {
        return Promise.resolve(jsonResponse({ forge_api: 1, request_id: REQUEST_ID, ok: true, result: { found: false } }));
      }
      if (url.endsWith('/diagnostics/console/notifications')) {
        return Promise.resolve(jsonResponse({ redisConnected: false, channel: 'none', retentionDays: 3, items: [] }));
      }
      if (url.includes('/mixed/workspace-skills')) {
        return Promise.resolve(jsonResponse({ workspaceId: PROJECT_ID, skills: [], truncated: false }));
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: restartFetch,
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
    const dagChildRow = await within(sidebar).findByTestId(
      `sidebar-project-thread-exec-${FAILED_RUN_ID}`,
    );
    await user.click(
      within(dagChildRow).getByRole('button', { name: /회차별 토론 종료 확정과 부재중 알림 복구/ }),
    );

    const studio = await screen.findByTestId('dag-studio-canvas-view');
    expect(within(studio).getByTestId(`dag-studio-node-${COORD_ID}`).textContent).toContain(
      'gemini-4-carbon · medium',
    );
    expect(within(studio).getByTestId(`dag-studio-node-${WORKER_ID}`).textContent).toContain(
      'gemini-4-neon · extra',
    );
    expect(within(studio).getByTestId(`dag-studio-node-${VERIFIER_ID}`).textContent).toContain(
      'gpt-6.2-astra · high',
    );

    await user.click(
      within(studio).getByRole('button', { name: /실패 단계\(Stage 1\)부터 다시 시작/ }),
    );

    await waitFor(() => {
      expect(addedMembers).toHaveLength(3);
    });

    // Must preserve exact mixed AGY + Codex profiles (NOT revert to all-GPT!)
    expect(addedMembers).toEqual([
      { rosterName: 'coordinator', profileId: PROF_CARBON },
      { rosterName: 'worker-1', profileId: PROF_NEON },
      { rosterName: 'verifier-1', profileId: PROF_ASTRA },
    ]);

    // Must preserve the original multi-line plan prompt (NOT fall back to short header title!)
    expect(postedBodies[0]).toContain('# 목표와 실행 범위');
    expect(postedBodies[0]).toContain('회차별 종료 커밋과 부재중 알림 복구를 검증한다.');

    // Must retire superseded failed run in-place and keep parentThreadId attached
    expect(
      upsertedMeta.some(
        (m) => m.item_kind === 'swarm' && m.item_id === FAILED_RUN_ID && m.is_deleted === true,
      ),
    ).toBe(true);
    expect(
      upsertedMeta.some(
        (m) =>
          m.item_kind === 'swarm' &&
          m.item_id === RESTARTED_RUN_ID &&
          m.parent_item_id === DISCUSSION_ID &&
          m.execution_mode === 'dag',
      ),
    ).toBe(true);
    expect(screen.getByTestId('dag-studio-canvas-view')).toBeTruthy();
  });

  it('pauses backend Swarm run via /pause without aborting, preserves per-node SQLite executionPreference across exit/reload, and resumes from paused stage without memory refs or carbon-high stamping', async () => {
    const user = userEvent.setup();
    const LIVE_RUN_ID = parseSwarmRunId('4ae48862-51b7-4b5b-9891-f7eb2e4f7317');
    const RESUMED_RUN_ID = parseSwarmRunId('8e7687b2-51b7-4b5b-9891-f7eb2e4f9999');
    const COORD_ID = parseSwarmMemberId('11111111-2222-4333-8444-111111111111');
    const WORKER_ID = parseSwarmMemberId('22222222-2222-4333-8444-222222222222');
    const VERIFIER_ID = parseSwarmMemberId('33333333-2222-4333-8444-333333333333');
    const PROF_CARBON_MED = parseProfileId('aaaa1111-1111-4111-8111-111111111111');
    const PROF_NEON_EXTRA = parseProfileId('bbbb2222-2222-4222-8222-222222222222');
    const PROF_ASTRA_HIGH = parseProfileId('cccc3333-3333-4333-8333-333333333333');
    const ORIGINAL_PROMPT =
      'SQLite authority regression verification prompt for Stage 2 resume without memory refs.';

    let liveRunState: 'ACTIVE' | 'ABORTED' = 'ACTIVE';
    let liveDriverStatus: 'RUNNING' | 'PAUSED' = 'RUNNING';
    const pauseCalls: string[] = [];
    const abortCalls: string[] = [];
    const singleProfileLookups: string[] = [];
    const createdProfiles: Array<{
      readonly profileId: string;
      readonly cliEngine: 'codex' | 'agy';
      readonly modelId: string;
      readonly effect: string;
    }> = [];
    const resumedAddedMembers: Array<{ readonly rosterName: string; readonly profileId: string }> =
      [];
    const resumedDispatchedRosters: string[] = [];
    const resumedMembersById = new Map<string, { readonly rosterName: string; readonly roleKind: 'COORDINATOR' | 'WORKER' | 'VERIFIER'; readonly profileId: string }>();
    const liveBoardBody = `@all\ncoordinator: Decompose task waves/slices, enforce disjoint write_files, and gate settlement.\nworker-1: Execute Stage 2 implementation\nverifier-1: Verify Stage 3 gate\nReturn your findings as your CLI response.\n\n${ORIGINAL_PROMPT}`;

    const carbonPref = {
      cliEngine: 'agy' as const,
      preferredModel: 'gemini-4-carbon',
      preferredReasoning: 'medium',
      capabilities: [],
      rolePromptDigestHex: null,
    };
    const astraPref = {
      cliEngine: 'codex' as const,
      preferredModel: 'gpt-6.2-astra',
      preferredReasoning: 'high',
      capabilities: [],
      rolePromptDigestHex: null,
    };

    const makeLiveRunWire = (): unknown => ({
      swarmRunId: LIVE_RUN_ID,
      workspaceId: PROJECT_ID,
      title: 'Pause & SQLite Stage 2 Resume',
      mode: { kind: 'STANDALONE', hybridTarget: null },
      state: liveRunState,
      maxMembers: 3,
      maxSpawnDepth: 0,
      maxTotalTurns: 12,
      totalTurnsUsed: 1,
      requiredVerifierQuorum: 1,
      allowWorkerAllMention: false,
      baselineCommitOid: 'a'.repeat(40),
      baselineTreeBlake3Hex: 'b'.repeat(64),
      convergedCommitOid: null,
      convergedTreeBlake3Hex: null,
      convergedDiffDigestHex: null,
      stallNudgeCount: 0,
      settlementRequestId: null,
      revision: liveRunState === 'ABORTED' ? 3 : 2,
      createdAtMs: 1_795_490_446_109,
      updatedAtMs: 1_795_490_469_343,
      replayed: false,
    });

    const makeLiveMembersWire = (): readonly unknown[] => [
      {
        memberId: COORD_ID,
        swarmRunId: LIVE_RUN_ID,
        workspaceId: PROJECT_ID,
        rosterName: 'coordinator',
        roleKind: 'COORDINATOR',
        parentMemberId: null,
        spawnDepth: 0,
        workspaceMode: 'INHERIT',
        worktreePath: null,
        memberState: 'WAITING',
        identity: {
          profileId: PROF_CARBON_MED,
          participantId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          principal: { kind: 'trusted_stdio', id: '' },
        },
        executionPreference: carbonPref,
        committedSeenSeq: 1,
        inflightTargetSeq: 1,
        activeSnapshotId: null,
        attemptEpoch: 1,
        turnsUsed: 1,
        pingPongPeerId: null,
        pingPongStreak: 0,
        lastOutputCommitOid: null,
        lastOutputTreeBlake3Hex: null,
        createdAtMs: 1_795_490_446_109,
        updatedAtMs: 1_795_490_450_000,
      },
      {
        // Intentionally omit wire executionPreference (null) while listProfiles(64) returns []
        // to prove pagination-proof single-profile lookup via GET /orchestrations/profiles/{profile_id}.
        memberId: WORKER_ID,
        swarmRunId: LIVE_RUN_ID,
        workspaceId: PROJECT_ID,
        rosterName: 'worker-1',
        roleKind: 'WORKER',
        parentMemberId: null,
        spawnDepth: 0,
        workspaceMode: 'SHARE',
        worktreePath: null,
        memberState:
          liveRunState === 'ABORTED'
            ? 'KILLED'
            : liveDriverStatus === 'PAUSED'
              ? 'WAKE_QUEUED'
              : 'WORKING',
        identity: {
          profileId: PROF_NEON_EXTRA,
          participantId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          principal: { kind: 'trusted_stdio', id: '' },
        },
        executionPreference: null,
        committedSeenSeq: 0,
        inflightTargetSeq: 1,
        activeSnapshotId: null,
        attemptEpoch: 1,
        turnsUsed: 0,
        pingPongPeerId: null,
        pingPongStreak: 0,
        lastOutputCommitOid: null,
        lastOutputTreeBlake3Hex: null,
        createdAtMs: 1_795_490_446_109,
        updatedAtMs: 1_795_490_469_343,
      },
      {
        memberId: VERIFIER_ID,
        swarmRunId: LIVE_RUN_ID,
        workspaceId: PROJECT_ID,
        rosterName: 'verifier-1',
        roleKind: 'VERIFIER',
        parentMemberId: null,
        spawnDepth: 0,
        workspaceMode: 'INHERIT',
        worktreePath: null,
        memberState: liveRunState === 'ABORTED' ? 'KILLED' : 'WAITING',
        identity: {
          profileId: PROF_ASTRA_HIGH,
          participantId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          principal: { kind: 'trusted_stdio', id: '' },
        },
        executionPreference: astraPref,
        committedSeenSeq: 0,
        inflightTargetSeq: 1,
        activeSnapshotId: null,
        attemptEpoch: 0,
        turnsUsed: 0,
        pingPongPeerId: null,
        pingPongStreak: 0,
        lastOutputCommitOid: null,
        lastOutputTreeBlake3Hex: null,
        createdAtMs: 1_795_490_446_109,
        updatedAtMs: 1_795_490_469_343,
      },
    ];

    const resumedRunWire = {
      swarmRunId: RESUMED_RUN_ID,
      workspaceId: PROJECT_ID,
      title: 'Pause & SQLite Stage 2 Resume',
      mode: { kind: 'STANDALONE', hybridTarget: null },
      state: 'ACTIVE',
      maxMembers: 3,
      maxSpawnDepth: 0,
      maxTotalTurns: 12,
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
      createdAtMs: 1_795_495_000_000,
      updatedAtMs: 1_795_495_000_000,
      replayed: false,
    };

    const makeBackendFetch = (): typeof fetch =>
      vi.fn<typeof fetch>((input, init) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const method = init?.method ?? 'GET';
        const bodyStr = typeof init?.body === 'string' ? init.body : '';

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
        if (url.endsWith(`/diagnostics/console/projects/${PROJECT_ID}/ensure-scope`)) {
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
          return Promise.resolve(
            jsonResponse({ forge_api: 1, request_id: REQUEST_ID, ok: true, result: { entries: [] } }),
          );
        }
        if (url.endsWith('/forges/activities/list')) {
          return Promise.resolve(
            jsonResponse({
              forge_api: 1,
              request_id: REQUEST_ID,
              ok: true,
              result: {
                scope: { workspace_id: PROJECT_ID, workspace_revision: 1, locator: FORGE_LOCATOR },
                activities: [],
              },
            }),
          );
        }
        if (url.endsWith('/orchestrations/workspaces/scopes')) {
          return Promise.resolve(
            jsonResponse([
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
            ]),
          );
        }
        if (url.endsWith('/diagnostics/console/cli')) {
          return Promise.resolve(jsonResponse(makeCliSettingsWire()));
        }
        if (url.endsWith('/diagnostics/console/discussion/personas')) {
          return Promise.resolve(jsonResponse({ personas: [] }));
        }
        if (url.endsWith('/diagnostics/console/discussions')) {
          return Promise.resolve(
            jsonResponse({
              sessions: [
                {
                  sessionId: 'disc-pause-resume',
                  workspaceId: PROJECT_ID,
                  workspaceName: 'herterarchy',
                  workspacePath: HOST_PATH,
                  goal: 'Pause & SQLite Stage 2 Resume',
                  presetId: 'architecture',
                  maxRounds: 2,
                  enableWebSearch: false,
                  models: {},
                  attachedSkills: [],
                  steps: [],
                  turns: [],
                  currentStepIndex: null,
                  status: 'completed',
                  stoppedByUser: false,
                  roundCounter: 2,
                  favorite: false,
                  startedAtMs: 1_795_000_000_000,
                  stepStartedAtMs: null,
                  updatedAtMs: 1_795_000_001_000,
                },
              ],
            }),
          );
        }
        if (url.includes('/diagnostics/console/discussions/disc-pause-resume') && method === 'PATCH') {
          return Promise.resolve(
            jsonResponse({
              sessionId: 'disc-pause-resume',
              workspaceId: PROJECT_ID,
              workspaceName: 'herterarchy',
              workspacePath: HOST_PATH,
              goal: 'Pause & SQLite Stage 2 Resume',
              presetId: 'architecture',
              maxRounds: 2,
              enableWebSearch: false,
              models: {},
              attachedSkills: [],
              steps: [],
              turns: [],
              currentStepIndex: null,
              status: 'completed',
              stoppedByUser: false,
              roundCounter: 2,
              favorite: false,
              startedAtMs: 1_795_000_000_000,
              stepStartedAtMs: null,
              updatedAtMs: 1_795_000_002_000,
            }),
          );
        }
        if (url.endsWith('/diagnostics/console/item-metadata') && method === 'GET') {
          return Promise.resolve(
            jsonResponse({
              items: [
                {
                  item_kind: 'swarm',
                  item_id: LIVE_RUN_ID,
                  workspace_id: PROJECT_ID,
                  custom_title: 'Pause & SQLite Stage 2 Resume',
                  is_favorite: false,
                  is_deleted: false,
                  updated_at_ms: 1_795_490_446_109,
                  parent_item_id: 'disc-pause-resume',
                  execution_mode: 'dag',
                },
              ],
            }),
          );
        }
        if (url.endsWith('/diagnostics/console/item-metadata') && method === 'POST') {
          return Promise.resolve(jsonResponse({ items: [] }));
        }
        if (url.endsWith('/orchestrations/profiles?limit=64') && method === 'GET') {
          // Intentionally empty (simulating >64 profiles pagination gap)
          return Promise.resolve(jsonResponse([]));
        }
        if (url.endsWith(`/orchestrations/profiles/${PROF_NEON_EXTRA}`) && method === 'GET') {
          singleProfileLookups.push(PROF_NEON_EXTRA);
          return Promise.resolve(
            jsonResponse(makeProfileWire('agy', 'gemini-4-neon', 'extra', PROF_NEON_EXTRA)),
          );
        }
        if (url.endsWith('/orchestrations/profiles') && method === 'POST') {
          const rec = parseJsonRecord(bodyStr);
          const pref = parseJsonRecord(JSON.stringify(rec.executionPreference ?? {}));
          const cliEngine: 'codex' | 'agy' = readStr(pref, 'cliEngine') === 'agy' ? 'agy' : 'codex';
          const modelId = readStr(rec, 'preferredModel');
          const effect = readStr(rec, 'preferredReasoning');
          const newProfileId = parseProfileId(
            `dddd4444-4444-4444-8444-${String(createdProfiles.length + 1).padStart(12, '0')}`,
          );
          createdProfiles.push({ profileId: newProfileId, cliEngine, modelId, effect });
          return Promise.resolve(
            jsonResponse({
              profile: makeProfileWire(cliEngine, modelId, effect, newProfileId),
              created: true,
            }),
          );
        }
        if (url.includes(`/orchestrations/workspaces/${PROJECT_ID}/swarms?`) && method === 'GET') {
          return Promise.resolve(jsonResponse({ runs: [makeLiveRunWire()] }));
        }
        if (url.endsWith(`/swarms/${LIVE_RUN_ID}/pause`) && method === 'POST') {
          pauseCalls.push(LIVE_RUN_ID);
          liveDriverStatus = 'PAUSED';
          return Promise.resolve(
            jsonResponse({
              run: makeLiveRunWire(),
              members: makeLiveMembersWire(),
              driverStatus: 'PAUSED',
              terminalDisposition: null,
            }),
          );
        }
        if (url.endsWith(`/swarms/${LIVE_RUN_ID}/abort`) && method === 'POST') {
          abortCalls.push(LIVE_RUN_ID);
          liveRunState = 'ABORTED';
          return Promise.resolve(jsonResponse(makeLiveRunWire()));
        }
        if (url.endsWith(`/swarms/${LIVE_RUN_ID}`) && method === 'GET') {
          return Promise.resolve(
            jsonResponse({
              run: makeLiveRunWire(),
              channels: [],
              members: makeLiveMembersWire(),
              subscriptions: [],
              pendingDoorbells: [],
              verificationPanel: null,
              verdicts: [],
              driverStatus: liveDriverStatus,
            }),
          );
        }
        if (url.includes(`/swarms/${LIVE_RUN_ID}/messages`) && method === 'GET') {
          return Promise.resolve(
            jsonResponse({
              messages: [
                {
                  messageId: parseSwarmMessageId('77777777-1111-4777-8777-777777777777'),
                  workspaceId: PROJECT_ID,
                  swarmRunId: LIVE_RUN_ID,
                  channelId: CHANNEL_ID,
                  channelName: 'main',
                  sequence: parseSwarmBoardSeq(1),
                  authorMemberId: null,
                  authorRosterName: 'operator',
                  authorEpoch: null,
                  body: liveBoardBody,
                  submittedAtMs: 1_795_490_446_200,
                },
              ],
              nextAfterSequence: null,
              hasMore: false,
            }),
          );
        }
        if (url.endsWith(`/diagnostics/console/workspaces/${PROJECT_ID}/swarms/launch`) && method === 'POST') {
          const rec = parseJsonRecord(bodyStr);
          const slots = Array.isArray(rec.agentSlots) ? rec.agentSlots : [];
          for (const rawSlot of slots) {
            const slotRec = parseJsonRecord(JSON.stringify(rawSlot));
            const role = readStr(slotRec, 'role');
            const provider = readStr(slotRec, 'provider') === 'agy' ? 'agy' : 'codex';
            const modelId = readStr(slotRec, 'modelId');
            const effect = readStr(slotRec, 'effect');
            const rosterName = role === 'COORDINATOR' ? 'coordinator' : role === 'VERIFIER' ? 'verifier-1' : 'worker-1';
            const profileId =
              rosterName === 'coordinator' ? PROF_CARBON_MED : rosterName === 'worker-1' ? PROF_NEON_EXTRA : PROF_ASTRA_HIGH;
            createdProfiles.push({ profileId, cliEngine: provider, modelId, effect });
            resumedAddedMembers.push({ rosterName, profileId });
            resumedDispatchedRosters.push(rosterName);
          }
          return Promise.resolve(
            jsonResponse(
              {
                run: { ...resumedRunWire, state: 'SETTLED' },
                mainChannel: {
                  channelId: CHANNEL_ID,
                  workspaceId: PROJECT_ID,
                  swarmRunId: RESUMED_RUN_ID,
                  name: 'main',
                  purpose: null,
                  createdByMemberId: null,
                  createdAtMs: 1_795_495_000_000,
                },
                members: makeLiveMembersWire().map((raw) => ({
                  ...(typeof raw === 'object' && raw !== null ? raw : {}),
                  swarmRunId: RESUMED_RUN_ID,
                  memberState: 'WAITING',
                  turnsUsed: 1,
                })),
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
        if (url.endsWith(`/orchestrations/workspaces/${PROJECT_ID}/swarms`) && method === 'POST') {
          return Promise.resolve(
            jsonResponse(
              {
                run: resumedRunWire,
                mainChannel: {
                  channelId: CHANNEL_ID,
                  workspaceId: PROJECT_ID,
                  swarmRunId: RESUMED_RUN_ID,
                  name: 'main',
                  purpose: null,
                  createdByMemberId: null,
                  createdAtMs: 1_795_495_000_000,
                },
              },
              201,
            ),
          );
        }
        if (url.endsWith(`/swarms/${RESUMED_RUN_ID}/members`) && method === 'POST') {
          const rec = parseJsonRecord(bodyStr);
          const identityRec = parseJsonRecord(JSON.stringify(rec.identity ?? {}));
          const memberId = readStr(rec, 'memberId');
          const rosterName = readStr(rec, 'rosterName');
          const rawRole = readStr(rec, 'roleKind').toUpperCase();
          const roleKind: 'COORDINATOR' | 'WORKER' | 'VERIFIER' =
            rawRole === 'COORDINATOR'
              ? 'COORDINATOR'
              : rawRole === 'VERIFIER'
                ? 'VERIFIER'
                : 'WORKER';
          const profileId = readStr(identityRec, 'profileId');
          resumedAddedMembers.push({ rosterName, profileId });
          resumedMembersById.set(memberId, { rosterName, roleKind, profileId });
          const matchedCreated = createdProfiles.find((p) => p.profileId === profileId);
          return Promise.resolve(
            jsonResponse(
              {
                memberId,
                swarmRunId: RESUMED_RUN_ID,
                workspaceId: PROJECT_ID,
                rosterName,
                roleKind,
                parentMemberId: null,
                spawnDepth: 0,
                workspaceMode: roleKind === 'WORKER' ? 'SHARE' : 'INHERIT',
                worktreePath: null,
                memberState: 'WAITING',
                identity: {
                  profileId,
                  participantId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
                  principal: { kind: 'trusted_stdio', id: '' },
                },
                executionPreference:
                  matchedCreated !== undefined
                    ? {
                        cliEngine: matchedCreated.cliEngine,
                        preferredModel: matchedCreated.modelId,
                        preferredReasoning: matchedCreated.effect,
                        capabilities: [],
                        rolePromptDigestHex: null,
                      }
                    : null,
                committedSeenSeq: 0,
                inflightTargetSeq: 1,
                activeSnapshotId: null,
                attemptEpoch: 0,
                turnsUsed: 0,
                pingPongPeerId: null,
                pingPongStreak: 0,
                lastOutputCommitOid: null,
                lastOutputTreeBlake3Hex: null,
                createdAtMs: 1_795_495_000_000,
                updatedAtMs: 1_795_495_000_000,
              },
              201,
            ),
          );
        }
        if (url.endsWith(`/swarms/${RESUMED_RUN_ID}/messages`) && method === 'POST') {
          const rec = parseJsonRecord(bodyStr);
          return Promise.resolve(
            jsonResponse(
              {
                message: {
                  messageId: parseSwarmMessageId(readStr(rec, 'messageId')),
                  workspaceId: PROJECT_ID,
                  swarmRunId: RESUMED_RUN_ID,
                  channelId: CHANNEL_ID,
                  channelName: 'main',
                  sequence: parseSwarmBoardSeq(1),
                  authorMemberId: null,
                  authorRosterName: 'operator',
                  authorEpoch: null,
                  body: readStr(rec, 'body'),
                  submittedAtMs: 1_795_495_000_100,
                },
                wokenMemberIds: Array.from(resumedMembersById.keys()),
                coalescedDoorbellMemberIds: [],
                replayed: false,
              },
              201,
            ),
          );
        }
        if (url.endsWith(`/swarms/${RESUMED_RUN_ID}`) && method === 'GET') {
          return Promise.resolve(
            jsonResponse({
              run: resumedRunWire,
              channels: [],
              members: [],
              subscriptions: [],
              pendingDoorbells: [],
              verificationPanel: null,
              verdicts: [],
            }),
          );
        }
        if (url.includes(`/swarms/${RESUMED_RUN_ID}/messages`) && method === 'GET') {
          return Promise.resolve(
            jsonResponse({ messages: [], nextAfterSequence: null, hasMore: false }),
          );
        }
        if (url.endsWith('/turns/dispatch') && method === 'POST') {
          const rec = parseJsonRecord(bodyStr);
          const memberId = url.split('/').at(-3) ?? '';
          const member = resumedMembersById.get(memberId);
          if (member === undefined) {
            return Promise.resolve(jsonResponse({}, 404));
          }
          resumedDispatchedRosters.push(member.rosterName);
          const prof = createdProfiles.find((p) => p.profileId === member.profileId);
          return Promise.resolve(
            jsonResponse(
              makeDispatchReceiptWire({
                swarmRunId: RESUMED_RUN_ID,
                memberId,
                rosterName: member.rosterName,
                roleKind: member.roleKind,
                profileId: member.profileId,
                snapshotId: readStr(rec, 'snapshotId'),
                activityId: readStr(rec, 'activityId') || ACTIVITY_ID,
                engine: prof?.cliEngine ?? 'codex',
                modelId: prof?.modelId ?? 'gpt-6.2-astra',
                effect: prof?.effect ?? 'high',
                worktreePath: readStr(rec, 'defaultWorktreePath'),
              }),
            ),
          );
        }
        if (url.endsWith('/diagnostics/console/notifications')) {
          return Promise.resolve(
            jsonResponse({ redisConnected: false, channel: 'none', retentionDays: 3, items: [] }),
          );
        }
        if (url.includes('/mixed/workspace-skills')) {
          return Promise.resolve(
            jsonResponse({ workspaceId: PROJECT_ID, skills: [], truncated: false }),
          );
        }
        return Promise.resolve(jsonResponse({}, 404));
      });

    // Session 1: Open running DAG, verify SQLite per-node model + reasoning (incl. single-profile lookup), and click Pause
    const firstMount = render(
      <App
        client={new GatewayClient({ baseUrl: 'http://127.0.0.1:7979', fetchImpl: makeBackendFetch() })}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
        desktopBridge={makeStubBridge()}
        initialCenterView="empty"
      />,
    );

    const sidebar1 = screen.getByLabelText('프로젝트와 최근 스레드');
    const row1 = await within(sidebar1).findByTestId(`sidebar-project-thread-exec-${LIVE_RUN_ID}`);
    await user.click(within(row1).getByRole('button', { name: /Pause & SQLite Stage 2 Resume/ }));

    const studio1 = await screen.findByTestId('dag-studio-canvas-view');
    await waitFor(() => {
      expect(within(studio1).getByTestId(`dag-studio-node-${COORD_ID}`).textContent).toContain(
        'gemini-4-carbon · medium',
      );
      expect(within(studio1).getByTestId(`dag-studio-node-${WORKER_ID}`).textContent).toContain(
        'gemini-4-neon · extra',
      );
      expect(within(studio1).getByTestId(`dag-studio-node-${VERIFIER_ID}`).textContent).toContain(
        'gpt-6.2-astra · high',
      );
    });
    expect(singleProfileLookups).toContain(PROF_NEON_EXTRA);

    // Pause MUST call backend POST .../pause (NOT /abort!) AND keep paused UI (`일시 중단됨` + `중단 지점(Stage 2)부터 이어하기`)
    await user.click(within(studio1).getByTestId('dag-pause-button'));
    await waitFor(() => {
      expect(pauseCalls).toEqual([LIVE_RUN_ID]);
    });
    expect(abortCalls).toEqual([]);
    expect(within(studio1).getByTestId('dag-overall-verdict-pill').textContent).toContain('일시 중단됨');
    expect(within(studio1).getByTestId('dag-retry-from-stage-button').textContent).toContain(
      '중단 지점(Stage 2)부터 이어하기',
    );

    // Session 2: Unmount completely (zero renderer memory state! Must NOT abort!) and reload from SQLite, then resume Stage 2
    firstMount.unmount();
    expect(abortCalls).toEqual([]);

    render(
      <App
        client={new GatewayClient({ baseUrl: 'http://127.0.0.1:7979', fetchImpl: makeBackendFetch() })}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
        desktopBridge={makeStubBridge()}
        initialCenterView="empty"
      />,
    );

    const sidebar2 = screen.getByLabelText('프로젝트와 최근 스레드');
    const row2 = await within(sidebar2).findByTestId(`sidebar-project-thread-exec-${LIVE_RUN_ID}`);
    await user.click(within(row2).getByRole('button', { name: /Pause & SQLite Stage 2 Resume/ }));

    const studio2 = await screen.findByTestId('dag-studio-canvas-view');
    await waitFor(() => {
      expect(
        within(studio2).getByTestId(`dag-studio-node-${COORD_ID}`).getAttribute('data-node-status'),
      ).toBe('verified');
      expect(within(studio2).getByTestId('dag-overall-verdict-pill').textContent).toContain('일시 중단됨');
    });
    expect(within(studio2).getByTestId(`dag-studio-node-${WORKER_ID}`).textContent).toContain(
      'gemini-4-neon · extra',
    );
    expect(within(studio2).getByTestId(`dag-studio-node-${VERIFIER_ID}`).textContent).toContain(
      'gpt-6.2-astra · high',
    );

    await user.click(within(studio2).getByTestId('dag-retry-from-stage-button'));

    await waitFor(() => {
      expect(resumedAddedMembers).toHaveLength(3);
    });

    // Exact SQLite profiles preserved (`medium` / `extra` / `high` — never defaulted to `carbon · high`)
    expect(
      createdProfiles.map(({ cliEngine, modelId, effect }) => ({ cliEngine, modelId, effect })),
    ).toEqual([
      { cliEngine: 'agy', modelId: 'gemini-4-carbon', effect: 'medium' },
      { cliEngine: 'agy', modelId: 'gemini-4-neon', effect: 'extra' },
      { cliEngine: 'codex', modelId: 'gpt-6.2-astra', effect: 'high' },
    ]);

    // Stage 1 (@coordinator) is verified but this SQLite fixture exposes no persisted snapshot
    // output for it, so reuse fails closed (no fabricated handoff) and it reruns with Stage 2/3.
    await waitFor(() => {
      expect(resumedDispatchedRosters).toEqual(['coordinator', 'worker-1', 'verifier-1']);
    });
  });

  it('fails closed on stage retry when SQLite member profile resolution fails while preserving paused UI state', async () => {
    const user = userEvent.setup();
    const BROKEN_RUN_ID = parseSwarmRunId('99998888-51b7-4b5b-9891-f7eb2e4f7317');
    const COORD_ID = parseSwarmMemberId('aaaa0001-2222-4333-8444-111111111111');
    const MISSING_PROFILE_ID = parseProfileId('eeee9999-9999-4999-8999-999999999999');
    let createSwarmPostCount = 0;
    let brokenRunState: 'ACTIVE' | 'ABORTED' = 'ACTIVE';

    const makeBrokenRunWire = (): unknown => ({
      swarmRunId: BROKEN_RUN_ID,
      workspaceId: PROJECT_ID,
      title: 'Unresolved Profile Fail-Closed Test',
      mode: { kind: 'STANDALONE', hybridTarget: null },
      state: brokenRunState,
      maxMembers: 1,
      maxSpawnDepth: 0,
      maxTotalTurns: 4,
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
      revision: brokenRunState === 'ABORTED' ? 3 : 2,
      createdAtMs: 1_795_490_446_109,
      updatedAtMs: 1_795_490_469_343,
      replayed: false,
    });

    const failClosedFetch: typeof fetch = vi.fn<typeof fetch>((input, init) => {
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
      if (url.endsWith(`/diagnostics/console/projects/${PROJECT_ID}/ensure-scope`)) {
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
        return Promise.resolve(
          jsonResponse({ forge_api: 1, request_id: REQUEST_ID, ok: true, result: { entries: [] } }),
        );
      }
      if (url.endsWith('/forges/activities/list')) {
        return Promise.resolve(
          jsonResponse({
            forge_api: 1,
            request_id: REQUEST_ID,
            ok: true,
            result: {
              scope: { workspace_id: PROJECT_ID, workspace_revision: 1, locator: FORGE_LOCATOR },
              activities: [],
            },
          }),
        );
      }
      if (url.endsWith('/orchestrations/workspaces/scopes')) {
        return Promise.resolve(
          jsonResponse([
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
          ]),
        );
      }
      if (url.endsWith('/diagnostics/console/cli')) {
        return Promise.resolve(jsonResponse(makeCliSettingsWire()));
      }
      if (url.endsWith('/diagnostics/console/discussion/personas')) {
        return Promise.resolve(jsonResponse({ personas: [] }));
      }
      if (url.endsWith('/diagnostics/console/discussions')) {
        return Promise.resolve(
          jsonResponse({
            sessions: [
              {
                sessionId: 'disc-fail-closed',
                workspaceId: PROJECT_ID,
                workspaceName: 'herterarchy',
                workspacePath: HOST_PATH,
                goal: 'Unresolved Profile Fail-Closed Test',
                presetId: 'architecture',
                maxRounds: 2,
                enableWebSearch: false,
                models: {},
                attachedSkills: [],
                steps: [],
                turns: [],
                currentStepIndex: null,
                status: 'completed',
                stoppedByUser: false,
                roundCounter: 2,
                favorite: false,
                startedAtMs: 1_795_000_000_000,
                stepStartedAtMs: null,
                updatedAtMs: 1_795_000_001_000,
              },
            ],
          }),
        );
      }
      if (url.endsWith('/diagnostics/console/item-metadata')) {
        return Promise.resolve(
          jsonResponse({
            items: [
              {
                item_kind: 'swarm',
                item_id: BROKEN_RUN_ID,
                workspace_id: PROJECT_ID,
                custom_title: 'Unresolved Profile Fail-Closed Test',
                is_favorite: false,
                is_deleted: false,
                updated_at_ms: 1_795_490_446_109,
                parent_item_id: 'disc-fail-closed',
                execution_mode: 'dag',
              },
            ],
          }),
        );
      }
      if (url.endsWith('/orchestrations/profiles?limit=64')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url.endsWith(`/orchestrations/profiles/${MISSING_PROFILE_ID}`)) {
        return Promise.resolve(jsonResponse({ code: 'NOT_FOUND', message: 'Profile deleted' }, 404));
      }
      if (url.includes(`/orchestrations/workspaces/${PROJECT_ID}/swarms?`) && method === 'GET') {
        return Promise.resolve(jsonResponse({ runs: [makeBrokenRunWire()] }));
      }
      if (url.endsWith(`/swarms/${BROKEN_RUN_ID}/pause`) && method === 'POST') {
        return Promise.resolve(
          jsonResponse({
            run: makeBrokenRunWire(),
            members: [],
            driverStatus: 'PAUSED',
          }),
        );
      }
      if (url.endsWith(`/swarms/${BROKEN_RUN_ID}/abort`) && method === 'POST') {
        brokenRunState = 'ABORTED';
        return Promise.resolve(jsonResponse(makeBrokenRunWire()));
      }
      if (url.endsWith(`/swarms/${BROKEN_RUN_ID}`) && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            run: makeBrokenRunWire(),
            channels: [],
            members: [
              {
                memberId: COORD_ID,
                swarmRunId: BROKEN_RUN_ID,
                workspaceId: PROJECT_ID,
                rosterName: 'coordinator',
                roleKind: 'COORDINATOR',
                parentMemberId: null,
                spawnDepth: 0,
                workspaceMode: 'INHERIT',
                worktreePath: null,
                memberState: brokenRunState === 'ABORTED' ? 'KILLED' : 'WORKING',
                identity: {
                  profileId: MISSING_PROFILE_ID,
                  participantId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
                  principal: { kind: 'trusted_stdio', id: '' },
                },
                executionPreference: null,
                committedSeenSeq: 0,
                inflightTargetSeq: 1,
                activeSnapshotId: null,
                attemptEpoch: 0,
                turnsUsed: 0,
                pingPongPeerId: null,
                pingPongStreak: 0,
                lastOutputCommitOid: null,
                lastOutputTreeBlake3Hex: null,
                createdAtMs: 1_795_490_446_109,
                updatedAtMs: 1_795_490_469_343,
              },
            ],
            subscriptions: [],
            pendingDoorbells: [],
            verificationPanel: null,
            verdicts: [],
          }),
        );
      }
      if (url.includes(`/swarms/${BROKEN_RUN_ID}/messages`) && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            messages: [
              {
                messageId: parseSwarmMessageId('77777777-2222-4777-8777-777777777777'),
                workspaceId: PROJECT_ID,
                swarmRunId: BROKEN_RUN_ID,
                channelId: CHANNEL_ID,
                channelName: 'main',
                sequence: parseSwarmBoardSeq(1),
                authorMemberId: null,
                authorRosterName: 'operator',
                authorEpoch: null,
                body: '@all\ncoordinator: Plan\nReturn your findings as your CLI response.\n\nOriginal prompt',
                submittedAtMs: 1_795_490_446_200,
              },
            ],
            nextAfterSequence: null,
            hasMore: false,
          }),
        );
      }
      if (
        (url.endsWith(`/diagnostics/console/workspaces/${PROJECT_ID}/swarms/launch`) ||
          url.endsWith(`/orchestrations/workspaces/${PROJECT_ID}/swarms`)) &&
        method === 'POST'
      ) {
        createSwarmPostCount += 1;
        return Promise.resolve(jsonResponse({}, 500));
      }
      if (url.endsWith('/diagnostics/console/notifications')) {
        return Promise.resolve(
          jsonResponse({ redisConnected: false, channel: 'none', retentionDays: 3, items: [] }),
        );
      }
      if (url.includes('/mixed/workspace-skills')) {
        return Promise.resolve(
          jsonResponse({ workspaceId: PROJECT_ID, skills: [], truncated: false }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    render(
      <App
        client={new GatewayClient({ baseUrl: 'http://127.0.0.1:7979', fetchImpl: failClosedFetch })}
        streamStore={new StreamBufferStore()}
        realtimeStore={new RealtimeSyncStore()}
        desktopBridge={makeStubBridge()}
        initialCenterView="empty"
      />,
    );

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
    expect(createSwarmPostCount).toBe(0);
    // Paused UI state MUST remain intact when retry fails closed (never flips to `강제 종료됨`)
    expect(within(studio).getByTestId('dag-overall-verdict-pill').textContent).toContain('일시 중단됨');
    expect(within(studio).getByTestId('dag-retry-from-stage-button').textContent).toContain(
      '중단 지점(Stage 1)부터 이어하기',
    );
  });
});
