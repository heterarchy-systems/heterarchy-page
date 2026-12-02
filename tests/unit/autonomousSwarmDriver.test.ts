import { describe, expect, it } from 'vitest';
import { isPlainRecord } from '../../src/shared/decode';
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
  parseSnapshotId,
  parseSwarmBoardSeq,
  parseSwarmChannelId,
  parseSwarmMemberId,
  parseSwarmMessageId,
  parseSwarmRevision,
  parseSwarmRunId,
  parseWorkspaceId,
  parseWorkspaceRevision,
  type SnapshotId,
} from '../../src/shared/ids';
import { planAutonomousRecruitment } from '../../src/renderer/api/autonomousSwarmRecruit';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { runComposerSwarm } from '../../src/renderer/api/runComposerSwarm';
import {
  createSwarmRunLiveSyncController,
  mergeNativeCardAgentsOnRun,
  resolveSwarmActiveMember,
} from '../../src/renderer/api/swarmLiveSyncHelpers';
import type {
  ForgeWorkspaceScope,
  RegisteredWorkspaceScope,
  SwarmRun,
} from '../../src/renderer/api/types';
import type { SwarmMemberView } from '../../src/renderer/components/types/uiModels';

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const LOCATION_ID = parseLocationId('22222222-2222-4222-8222-222222222222');
const RUN_ID = parseSwarmRunId('33333333-3333-4333-8333-333333333333');
const GOAL_ID = parseGoalId(RUN_ID);
const NODE_ID = parseNodeId(RUN_ID);
const CHANNEL_ID = parseSwarmChannelId('44444444-4444-4444-8444-444444444444');
const ACTIVITY_ID = parseActivityId('55555555-5555-4555-8555-555555555555');
const REQUEST_ID = parseRequestId('99999999-9999-4999-8999-999999999999');

const SCOPE: ForgeWorkspaceScope = {
  workspace_id: WORKSPACE_ID,
  workspace_revision: parseWorkspaceRevision(1),
  locator: {
    location_id: LOCATION_ID,
    expected_revision: parseLocationRevision(1),
    relative_root: '/tmp/heterarchy-autonomous-swarm-test',
  },
};

const REGISTERED_SCOPE: RegisteredWorkspaceScope = {
  workspaceId: WORKSPACE_ID,
  revision: parseScopeRevision(1),
  locationId: LOCATION_ID,
  locationRevision: parseLocationRevision(1),
  workspaceRevision: parseWorkspaceRevision(1),
  locator: `v1:${LOCATION_ID}:1:/tmp/heterarchy-autonomous-swarm-test`,
  generation: 1,
  active: true,
  updatedAtMs: 1_000,
  replayed: false,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function sseResponse(snapshotId: string, text: string): Response {
  const payload = [
    `event: snapshot_prefix\ndata: ${JSON.stringify({ snapshotId, workspaceId: WORKSPACE_ID, offset: text.length, text, status: 'EXITED' })}\n\n`,
    `event: completed\ndata: ${JSON.stringify({ snapshotId, totalBytes: text.length, status: 'EXITED', exitCode: 0 })}\n\n`,
  ].join('');
  return new Response(payload, {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  });
}

function parseJsonBody(raw: string | null): Readonly<Record<string, unknown>> {
  if (raw === null) {
    throw new Error('Expected JSON body');
  }
  const parsed: unknown = JSON.parse(raw);
  if (!isPlainRecord(parsed)) {
    throw new Error('Expected plain JSON object');
  }
  return parsed;
}

function readRecordField(
  record: Readonly<Record<string, unknown>>,
  key: string,
): Readonly<Record<string, unknown>> {
  const val = record[key];
  if (!isPlainRecord(val)) {
    throw new Error(`Expected record field: ${key}`);
  }
  return val;
}

function makeSwarmRunStub(runId = RUN_ID): SwarmRun {
  return {
    swarmRunId: runId,
    workspaceId: WORKSPACE_ID,
    title: 'Autonomous Swarm Run',
    mode: { kind: 'STANDALONE', hybridTarget: null },
    state: 'ACTIVE',
    maxMembers: 4,
    maxSpawnDepth: 4,
    maxTotalTurns: 16,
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
    revision: parseSwarmRevision(1),
    excludedModels: [],
    createdAtMs: 1_000,
    updatedAtMs: 1_000,
    replayed: false,
  };
}

function makeMemberView(
  id: string,
  rosterName: string,
  state: SwarmMemberView['memberState'],
): SwarmMemberView {
  return {
    memberId: id,
    rosterName,
    roleKind: rosterName === 'coordinator' ? 'COORDINATOR' : 'WORKER',
    profileId: `profile-${id}`,
    modelLabel: 'gpt-6-luna',
    memberState: state,
    workspaceMode: rosterName === 'coordinator' ? 'INHERIT' : 'SHARE',
    worktreePath: null,
    committedSeenSeq: 1,
    inflightTargetSeq: 0,
    activeSnapshotId: null,
    latestSnapshotId: null,
    turnsUsed: 0,
  };
}

describe('planAutonomousRecruitment', () => {
  it('parses swarm-recruit JSON, strips fence from cleanSummary, canonicalizes models, replaces excluded models, and clamps effects', () => {
    const coordinatorResponse = [
      'Architecture Plan: split API parser and tests cleanly.',
      '',
      '```swarm-recruit',
      JSON.stringify(
        {
          members: [
            {
              rosterName: 'Coordinator',
              role: 'worker',
              model: 'gpt-6-luna',
              effect: 'max',
              allowSubagents: true,
              brief: 'OWNED_FILES: src/parser.ts\nImplement token parser.',
            },
            {
              rosterName: 'verifier-1',
              role: 'verifier',
              model: 'claude-opus-5-5-high',
              effect: 'ultra',
              allowSubagents: false,
              brief: 'Inspect parser diff and run unit tests.',
            },
          ],
        },
        null,
        2,
      ),
      '```',
    ].join('\n');

    const plan = planAutonomousRecruitment({
      coordinatorResponse,
      originalPrompt: 'Implement token parser',
      maxMembers: 4,
      excludedModelIds: ['gpt-6-luna'],
      coordinatorModelId: 'gpt-6.2-astra',
      coordinatorProvider: 'codex',
      coordinatorEffect: 'high',
    });

    expect(plan.usedFallback).toBe(false);
    expect(plan.cleanSummary).toBe('Architecture Plan: split API parser and tests cleanly.');
    expect(plan.members).toHaveLength(2);

    const worker = plan.members[0];
    const verifier = plan.members[1];
    expect(worker?.rosterName).toBe('worker-1');
    expect(worker?.role).toBe('worker');
    expect(worker?.modelId).not.toBe('gpt-6-luna');
    expect(worker?.allowSubagents).toBe(true);

    expect(verifier?.rosterName).toBe('verifier-1');
    expect(verifier?.role).toBe('verifier');
    expect(verifier?.modelId).toBe('claude-opus-5-5');
    expect(verifier?.effect).toBe('high');
  });

  it('clamps recruited count to maxMembers - 1 and ensures at least 1 verifier when remainingSlots >= 2', () => {
    const coordinatorResponse = [
      '```swarm-recruit',
      JSON.stringify({
        members: [
          { rosterName: 'w1', role: 'worker', model: 'gpt-6-luna', effect: 'max', brief: 'Slice 1' },
          { rosterName: 'w2', role: 'worker', model: 'gpt-6-luna', effect: 'max', brief: 'Slice 2' },
          { rosterName: 'w3', role: 'worker', model: 'gpt-6-luna', effect: 'max', brief: 'Slice 3' },
        ],
      }),
      '```',
    ].join('\n');

    const plan = planAutonomousRecruitment({
      coordinatorResponse,
      originalPrompt: 'Build feature',
      maxMembers: 3,
      coordinatorModelId: 'gpt-6.2-astra',
      coordinatorProvider: 'codex',
      coordinatorEffect: 'high',
    });

    expect(plan.members).toHaveLength(2);
    expect(plan.members.filter((m) => m.role === 'worker')).toHaveLength(1);
    expect(plan.members.filter((m) => m.role === 'verifier')).toHaveLength(1);
  });

  it('synthesizes resilient fallback team when fence is omitted, and respects NO_RECRUITMENT_NEEDED', () => {
    const fallback4 = planAutonomousRecruitment({
      coordinatorResponse: 'Step 1: build parser. Step 2: add tests.',
      originalPrompt: 'Build parser',
      maxMembers: 4,
      excludedModelIds: ['gemini', 'claude'],
      coordinatorModelId: 'gpt-6.2-astra',
      coordinatorProvider: 'codex',
      coordinatorEffect: 'high',
    });

    expect(fallback4.usedFallback).toBe(true);
    expect(fallback4.members).toHaveLength(3);
    expect(fallback4.members.filter((m) => m.role === 'worker')).toHaveLength(2);
    expect(fallback4.members.filter((m) => m.role === 'verifier')).toHaveLength(1);
    expect(fallback4.members.every((m) => m.provider === 'codex')).toBe(true);
    expect(fallback4.members[0]?.brief).toContain('Step 1: build parser. Step 2: add tests.');

    const fallback2 = planAutonomousRecruitment({
      coordinatorResponse: 'Single-slice change.',
      originalPrompt: 'Small edit',
      maxMembers: 2,
      coordinatorModelId: 'gpt-6.2-astra',
      coordinatorProvider: 'codex',
      coordinatorEffect: 'high',
    });
    expect(fallback2.members).toHaveLength(1);
    expect(fallback2.members[0]?.role).toBe('worker');

    const noRecruit = planAutonomousRecruitment({
      coordinatorResponse: 'Direct answer only. NO_RECRUITMENT_NEEDED',
      originalPrompt: 'Explain architecture',
      maxMembers: 4,
      coordinatorModelId: 'gpt-6.2-astra',
      coordinatorProvider: 'codex',
      coordinatorEffect: 'high',
    });
    expect(noRecruit.usedFallback).toBe(false);
    expect(noRecruit.members).toHaveLength(0);
  });
});

describe('runComposerSwarm autonomous multi-wave driver', () => {
  it('drives Coordinator Turn 1 -> recruit & admit -> Workers parallel -> Verifier -> Coordinator synthesis without duplicate wakeup', async () => {
    const now = Date.now();
    const controller = new AbortController();
    let profileSeq = 0;
    let boardSeq = 0;

    interface MockMember {
      readonly memberId: ReturnType<typeof parseSwarmMemberId>;
      readonly rosterName: string;
      readonly roleKind: string;
      readonly parentMemberId: string | null;
      readonly workspaceMode: string;
      readonly profileId: string;
      readonly participantId: string;
      readonly principalKind: string;
      readonly principalId: string;
      readonly engine: 'codex' | 'agy';
      readonly model: string;
      readonly reasoning: string;
      attemptEpoch: number;
      memberState: 'WAITING' | 'WAKE_QUEUED' | 'WORKING';
    }

    const toMemberWire = (
      m: MockMember,
      stateOverride?: 'WAITING' | 'WAKE_QUEUED' | 'WORKING',
      activeSnapshotId: string | null = null,
    ): unknown => ({
      memberId: m.memberId,
      swarmRunId: RUN_ID,
      workspaceId: WORKSPACE_ID,
      rosterName: m.rosterName,
      roleKind: m.roleKind.toUpperCase(),
      parentMemberId: m.parentMemberId,
      spawnDepth: m.parentMemberId === null ? 0 : 1,
      workspaceMode: m.workspaceMode.toUpperCase(),
      worktreePath: null,
      memberState: stateOverride ?? m.memberState,
      identity: {
        profileId: m.profileId,
        participantId: m.participantId,
        principal: { kind: m.principalKind, id: m.principalId },
      },
      committedSeenSeq: boardSeq,
      inflightTargetSeq: boardSeq,
      activeSnapshotId,
      attemptEpoch: m.attemptEpoch,
      turnsUsed: m.attemptEpoch,
      pingPongPeerId: null,
      pingPongStreak: 0,
      lastOutputCommitOid: null,
      lastOutputTreeBlake3Hex: null,
      createdAtMs: now,
      updatedAtMs: now,
    });

    const profilesById = new Map<string, { engine: 'codex' | 'agy'; model: string; reasoning: string }>();
    const members: MockMember[] = [];
    const dispatchOrder: string[] = [];
    const postedBodies: { authorMemberId: string | null; body: string }[] = [];
    const streamBySnapshotId = new Map<string, string>();
    const onRunMemberCounts: number[] = [];

    const fakeFetch: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? init.body : null;

      if (url.includes('/forges/activities')) {
        return Promise.resolve(
          jsonResponse({
            forge_api: 1,
            request_id: REQUEST_ID,
            ok: true,
            result: {
              activities: [
                {
                  activity_id: ACTIVITY_ID,
                  state: 'open',
                  liveness: 'live',
                  lease_owner_id: null,
                  lease_revision: 0,
                  lease_until_ms: null,
                },
              ],
            },
          }),
        );
      }
      if (url.endsWith('/diagnostics/console/cli')) {
        return Promise.resolve(
          jsonResponse({
            detected_at_ms: now,
            tools: [
              {
                tool: 'codex',
                display_name: 'Codex CLI',
                configured_path: null,
                effective_path: '/usr/local/bin/codex',
                source: 'path',
                detected_candidates: ['/usr/local/bin/codex'],
                executable_valid: true,
                version: '0.172.0',
                login_state: 'logged_in',
                login_detail: 'authenticated',
                json_stream_mode: 'jsonl',
                notes: [],
              },
              {
                tool: 'agy',
                display_name: 'Antigravity CLI',
                configured_path: null,
                effective_path: '/usr/local/bin/agy',
                source: 'path',
                detected_candidates: ['/usr/local/bin/agy'],
                executable_valid: true,
                version: '2.0.0',
                login_state: 'logged_in',
                login_detail: 'authenticated',
                json_stream_mode: 'jsonl',
                notes: [],
              },
            ],
          }),
        );
      }
      if (url.endsWith('/orchestrations/profiles?limit=64')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url.endsWith('/orchestrations/profiles') && method === 'POST') {
        profileSeq += 1;
        const req = parseJsonBody(body);
        const pref = readRecordField(req, 'executionPreference');
        const profileId = parseProfileId(`66666666-6666-4666-8666-${String(profileSeq).padStart(12, '0')}`);
        const engine = pref.cliEngine === 'agy' ? 'agy' : 'codex';
        const model = typeof pref.preferredModel === 'string' ? pref.preferredModel : 'gpt-6-luna';
        const reasoning = typeof pref.preferredReasoning === 'string' ? pref.preferredReasoning : 'high';
        profilesById.set(profileId, { engine, model, reasoning });
        return Promise.resolve(
          jsonResponse({
            profile: {
              profileId,
              requestId: REQUEST_ID,
              stableName: req.stableName,
              displayName: req.displayName,
              providerFamily: 'unbound',
              lifecycleState: 'active',
              creationOrigin: 'user_manual',
              preferredModel: model,
              preferredReasoning: reasoning,
              baseCapabilities: [],
              executionPreference: pref,
              createdAtMs: now,
              updatedAtMs: now,
              lastUsedAtMs: null,
              revision: parseProfileRevision(1),
            },
            created: true,
          }),
        );
      }
      if (url.endsWith('/swarms') && method === 'POST') {
        return Promise.resolve(
          jsonResponse({
            run: makeSwarmRunStub(),
            mainChannel: {
              channelId: CHANNEL_ID,
              swarmRunId: RUN_ID,
              workspaceId: WORKSPACE_ID,
              name: 'main',
              purpose: null,
              createdByMemberId: null,
              createdAtMs: now,
            },
          }),
        );
      }
      if (url.endsWith(`/swarms/${RUN_ID}/members`) && method === 'POST') {
        const req = parseJsonBody(body);
        const identity = readRecordField(req, 'identity');
        const principal = readRecordField(identity, 'principal');
        const profileId = String(identity.profileId);
        const prof = profilesById.get(profileId) ?? { engine: 'codex', model: 'gpt-6.2-astra', reasoning: 'high' };
        const member: MockMember = {
          memberId: parseSwarmMemberId(String(req.memberId)),
          rosterName: String(req.rosterName),
          roleKind: String(req.roleKind),
          parentMemberId: typeof req.parentMemberId === 'string' ? req.parentMemberId : null,
          workspaceMode: String(req.workspaceMode),
          profileId,
          participantId: String(identity.participantId),
          principalKind: String(principal.kind),
          principalId: String(principal.id),
          engine: prof.engine,
          model: prof.model,
          reasoning: prof.reasoning,
          attemptEpoch: 0,
          memberState: 'WAITING',
        };
        members.push(member);
        return Promise.resolve(jsonResponse(toMemberWire(member)));
      }
      if (url.endsWith(`/swarms/${RUN_ID}/messages`) && method === 'POST') {
        boardSeq += 1;
        const req = parseJsonBody(body);
        const text = String(req.body);
        const authorId = typeof req.authorMemberId === 'string' ? req.authorMemberId : null;
        postedBodies.push({ authorMemberId: authorId, body: text });
        const wokenIds: string[] = [];
        for (const m of members) {
          if (text.includes(`@${m.rosterName}`) && m.memberId !== authorId) {
            m.memberState = 'WAKE_QUEUED';
            wokenIds.push(m.memberId);
          }
        }
        return Promise.resolve(
          jsonResponse({
            message: {
              messageId: parseSwarmMessageId(String(req.messageId)),
              workspaceId: WORKSPACE_ID,
              sequence: parseSwarmBoardSeq(boardSeq),
              swarmRunId: RUN_ID,
              channelId: CHANNEL_ID,
              channelName: 'main',
              authorMemberId: authorId,
              authorRosterName: members.find((m) => m.memberId === authorId)?.rosterName ?? 'operator',
              authorEpoch: null,
              body: text,
              submittedAtMs: now,
            },
            wokenMemberIds: wokenIds,
            coalescedDoorbellMemberIds: [],
            replayed: false,
          }),
        );
      }
      if (url.endsWith(`/swarms/${RUN_ID}`) && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            run: makeSwarmRunStub(),
            channels: [
              {
                channelId: CHANNEL_ID,
                swarmRunId: RUN_ID,
                workspaceId: WORKSPACE_ID,
                name: 'main',
                purpose: null,
                createdByMemberId: null,
                createdAtMs: now,
              },
            ],
            members: members.map((m) => toMemberWire(m)),
            subscriptions: [],
            pendingDoorbells: [],
            verificationPanel: null,
            verdicts: [],
          }),
        );
      }
      if (url.endsWith('/dispatch') && method === 'POST') {
        const req = parseJsonBody(body);
        const segments = new URL(url).pathname.split('/');
        const memberId = segments[segments.lastIndexOf('members') + 1] ?? '';
        const member = members.find((m) => m.memberId === memberId);
        if (member === undefined) {
          return Promise.resolve(new Response('missing member', { status: 404 }));
        }
        member.attemptEpoch += 1;
        member.memberState = 'WAITING';
        const snapshotId = String(req.snapshotId);
        dispatchOrder.push(`${member.rosterName}#${String(member.attemptEpoch)}`);

        if (member.rosterName === 'coordinator' && member.attemptEpoch === 1) {
          streamBySnapshotId.set(
            snapshotId,
            [
              '[RESPONSE:codex] Architectural Plan: implement feature with 1 worker and 1 verifier.',
              '```swarm-recruit',
              JSON.stringify({
                members: [
                  {
                    rosterName: 'worker-1',
                    role: 'worker',
                    model: 'gpt-6-luna',
                    effect: 'max',
                    allowSubagents: false,
                    brief: 'OWNED_FILES: src/feature.ts\nImplement feature cleanly.',
                  },
                  {
                    rosterName: 'verifier-1',
                    role: 'verifier',
                    model: 'gpt-6-luna',
                    effect: 'xhigh',
                    allowSubagents: false,
                    brief: 'Verify feature diff and run gates.',
                  },
                ],
              }),
              '```',
              '[RESULT:codex] status=SUCCESS',
            ].join('\n'),
          );
        } else if (member.rosterName === 'worker-1') {
          streamBySnapshotId.set(snapshotId, '[RESPONSE:codex] Implemented src/feature.ts cleanly.\n[RESULT:codex] status=SUCCESS');
        } else if (member.rosterName === 'verifier-1') {
          streamBySnapshotId.set(snapshotId, '[RESPONSE:codex] Verified src/feature.ts: PASS.\n[RESULT:codex] status=SUCCESS');
        } else {
          streamBySnapshotId.set(snapshotId, '[RESPONSE:codex] Final synthesis: feature implemented and verified.\n[RESULT:codex] status=SUCCESS');
        }

        const committedSnapshot = {
          snapshotId,
          workspaceId: WORKSPACE_ID,
          goalId: GOAL_ID,
          dagRevision: 1,
          nodeId: NODE_ID,
          assignmentId: parseAssignmentId(member.memberId),
          attempt: member.attemptEpoch,
          activityId: typeof req.activityId === 'string' ? req.activityId : ACTIVITY_ID,
          profileId: member.profileId,
          profileRevision: parseProfileRevision(1),
          resolvedEngine: member.engine,
          resolvedModel: member.model,
          resolvedReasoning: member.reasoning,
          rolePromptDigestHex: null,
          worktreePath: '/tmp/heterarchy-autonomous-swarm-test',
          leaseId: typeof req.leaseId === 'string' ? req.leaseId : 'lease-1',
          leaseRevision: 1,
          leaseExpiresAtMs: now + 60_000,
          mcpGrant: null,
          permissions: {
            allowWorkspaceWrite: true,
            allowLocalShell: true,
            allowNetwork: false,
          },
          timeouts: {
            startupTimeoutMs: 15_000,
            executionTimeoutMs: 300_000,
            terminationGraceMs: 5_000,
          },
          committedAtMs: now,
        };

        return Promise.resolve(
          jsonResponse({
            wakeupBatch: {
              swarmRunId: RUN_ID,
              member: toMemberWire(member, 'WORKING', snapshotId),
              snapshotId,
              committedSeenSeq: parseSwarmBoardSeq(Math.max(0, boardSeq - 1)),
              inflightTargetSeq: parseSwarmBoardSeq(boardSeq),
              messages: [],
              totalBodyBytes: 0,
            },
            committedSnapshot,
            supervision: {
              status: 'EXITED',
              ledger: {
                snapshotId,
                workspaceId: WORKSPACE_ID,
                goalId: GOAL_ID,
                dagRevision: 1,
                nodeId: NODE_ID,
                assignmentId: committedSnapshot.assignmentId,
                attempt: committedSnapshot.attempt,
                state: {
                  status: 'EXITED',
                  ownership: null,
                  exitCode: 0,
                  unknownReason: null,
                  observedAtMs: now,
                },
                revision: 1,
                updatedAtMs: now,
              },
              exitCode: 0,
              termination: null,
              unknownReason: null,
            },
            disposition: {
              kind: 'COMPLETED',
              member: toMemberWire(member, 'WAITING', null),
              exitCode: 0,
              timedOut: false,
            },
            usedParentSpawnerSlot: false,
          }),
        );
      }
      if (url.includes('/execution-snapshots/') && url.includes('/output-stream')) {
        const match = /\/execution-snapshots\/([^/]+)\/output-stream/.exec(url);
        const snapId = match?.[1] ?? '';
        const text = streamBySnapshotId.get(snapId);
        if (text !== undefined) {
          return Promise.resolve(sseResponse(snapId, text));
        }
        return Promise.resolve(new Response('not found', { status: 404 }));
      }
      return Promise.resolve(new Response(`unexpected ${method} ${url}`, { status: 404 }));
    };

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: fakeFetch,
    });

    await runComposerSwarm({
      client,
      scope: SCOPE,
      registeredScope: REGISTERED_SCOPE,
      mode: { kind: 'STANDALONE', hybridTarget: null },
      count: 4,
      autonomousCoordinator: true,
      provider: 'codex',
      modelId: 'gpt-6.2-astra',
      effect: 'high',
      prompt: 'Build and verify feature',
      observer: {
        onCreateRequested: () => undefined,
        onRun: (_run, currentMembers) => {
          onRunMemberCounts.push(currentMembers.length);
        },
        onSnapshot: () => undefined,
        onOutcome: () => undefined,
      },
      signal: controller.signal,
    });

    // Strict multi-wave order: coordinator#1 -> worker-1#1 -> verifier-1#1 -> coordinator#2
    expect(dispatchOrder).toEqual(['coordinator#1', 'worker-1#1', 'verifier-1#1', 'coordinator#2']);

    // Recruited members admitted under coordinator with distinct verifier profile and right workspaceMode
    expect(members).toHaveLength(3);
    const coord = members.find((m) => m.rosterName === 'coordinator');
    const worker = members.find((m) => m.rosterName === 'worker-1');
    const verifier = members.find((m) => m.rosterName === 'verifier-1');
    expect(worker?.parentMemberId).toBe(coord?.memberId);
    expect(worker?.workspaceMode).toBe('share');
    expect(verifier?.parentMemberId).toBe(coord?.memberId);
    expect(verifier?.workspaceMode).toBe('inherit');
    expect(verifier?.profileId).not.toBe(worker?.profileId);
    expect(verifier?.profileId).not.toBe(coord?.profileId);

    // Observer notified progressively as recruited members joined
    expect(onRunMemberCounts).toContain(1);
    expect(onRunMemberCounts).toContain(2);
    expect(onRunMemberCounts).toContain(3);

    // Clean summary stripped swarm-recruit fence; no duplicate wakeup post for coordinator synthesis
    expect(postedBodies.some((p) => p.body.includes('swarm-recruit'))).toBe(false);
    expect(
      postedBodies.some((p) =>
        p.body.includes('All recruited workers and verifiers have completed'),
      ),
    ).toBe(false);
    expect(
      postedBodies.some(
        (p) => p.authorMemberId === coord?.memberId && p.body.startsWith('[done]\nFinal synthesis:'),
      ),
    ).toBe(true);
  });
});

describe('Swarm live observer sync helpers', () => {
  it('refreshes swarmRun in swarm mode across onRun, onSnapshot, onOutcome, and finally, and auto-focuses newly working member', () => {
    const refreshedRunIds: string[] = [];
    const autoFocused: { memberId: string; snapshotId: SnapshotId }[] = [];
    const run = makeSwarmRunStub();
    const coord = { memberId: 'm-coord', rosterName: 'coordinator', role: 'coordinator', objective: 'Plan' };
    const worker = { memberId: 'm-worker', rosterName: 'worker-1', role: 'worker', objective: 'Build' };
    const snap1 = parseSnapshotId('77777777-7777-4777-8777-777777777771');
    const snap2 = parseSnapshotId('77777777-7777-4777-8777-777777777772');

    const sync = createSwarmRunLiveSyncController({
      mode: 'swarm',
      expectedDagMemberCount: 4,
      refreshRun: (runId) => {
        refreshedRunIds.push(runId);
      },
      onAutoFocusSwarmMember: (memberId, snapshotId) => {
        autoFocused.push({ memberId, snapshotId });
      },
    });

    sync.handleRun(run, [coord]);
    expect(refreshedRunIds).toHaveLength(1);

    // Repeated onSnapshot for same member+snapshot refreshes only once and focuses coordinator
    sync.handleSnapshot(coord, snap1);
    sync.handleSnapshot(coord, snap1);
    expect(refreshedRunIds).toHaveLength(2);
    expect(autoFocused).toEqual([{ memberId: 'm-coord', snapshotId: snap1 }]);

    // Coordinator completes -> refreshes immediately
    sync.handleOutcome(coord);
    expect(refreshedRunIds).toHaveLength(3);

    // Recruited worker joins -> member count changed -> refreshes immediately
    sync.handleRun(run, [coord, worker]);
    expect(refreshedRunIds).toHaveLength(4);

    // Worker starts working -> since coordinator is no longer working, auto-focuses worker
    sync.handleSnapshot(worker, snap2);
    expect(refreshedRunIds).toHaveLength(5);
    expect(autoFocused).toEqual([
      { memberId: 'm-coord', snapshotId: snap1 },
      { memberId: 'm-worker', snapshotId: snap2 },
    ]);

    sync.handleFinally(null);
    expect(refreshedRunIds).toHaveLength(6);

    // mergeNativeCardAgentsOnRun preserves coordinator status/snapshot when roster expands
    const card1 = mergeNativeCardAgentsOnRun({
      previousCard: {
        kind: 'native_run',
        mode: 'swarm',
        runId: run.swarmRunId,
        title: run.title,
        agentCount: 1,
        topologyLabelKey: 'swarm.liveSync.swarmTopology',
        modelLabel: 'gpt-6.2-astra',
        effectLabel: 'high',
        state: 'ACTIVE',
        agents: [
          {
            agentId: 'm-coord',
            handle: 'coordinator',
            roleBadge: 'coordinator',
            stageLabel: 'Swarm',
            objective: 'Plan',
            status: 'DONE',
            snapshotId: snap1,
          },
        ],
      },
      mode: 'swarm',
      run,
      members: [coord, worker],
      modelLabel: 'gpt-6.2-astra',
      effectLabel: 'high',
    });
    expect(card1.agents[0]?.status).toBe('DONE');
    expect(card1.agents[0]?.snapshotId).toBe(snap1);
    expect(card1.agents[1]?.status).toBe('WAITING');

    // SwarmStudioCanvasView activeMember follows updated selectedMemberName when App auto-focuses
    const membersView = [
      makeMemberView('m-coord', 'coordinator', 'WAITING'),
      makeMemberView('m-worker', 'worker-1', 'WORKING'),
    ];
    const resolvedAfterAutoFocus = resolveSwarmActiveMember({
      members: membersView,
      focusedSelection: {
        memberId: 'm-coord',
        syncedSelectedName: 'coordinator',
        syncedRunId: run.swarmRunId,
      },
      selectedMemberName: 'worker-1',
      currentRunId: run.swarmRunId,
    });
    expect(resolvedAfterAutoFocus?.rosterName).toBe('worker-1');
  });
});
