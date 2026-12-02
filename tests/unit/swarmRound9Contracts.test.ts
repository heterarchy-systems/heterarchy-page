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
  parseSwarmBoardSeq,
  parseSwarmChannelId,
  parseSwarmMemberId,
  parseSwarmMessageId,
  parseSwarmPanelId,
  parseSwarmRevision,
  parseSwarmRunId,
  parseSwarmVerdictId,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../src/shared/ids';
import { executionModelExclusions } from '../../src/renderer/config/executionModelMode';
import {
  resolveCoordinatorSelectionForExclusions,
  sanitizePromptModelPrescriptions,
} from '../../src/renderer/config/modelPromptSanitizer';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { runComposerSwarm } from '../../src/renderer/api/runComposerSwarm';
import { resolveHeaderStudioToggleVisibility } from '../../src/renderer/api/swarmLiveSyncHelpers';
import type {
  ForgeWorkspaceScope,
  RegisteredWorkspaceScope,
  SwarmRun,
} from '../../src/renderer/api/types';
import {
  buildAutoAgentSlots,
  reconcileAgentSlots,
} from '../../src/renderer/components/center/orchestrationPromptBuilders';
import { projectOrchestrationWaveToDagState } from '../../src/renderer/components/center/waveDagProjection';
import type { SwarmRunView } from '../../src/renderer/components/types/uiModels';

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const LOCATION_ID = parseLocationId('22222222-2222-4222-8222-222222222222');
const RUN_ID = parseSwarmRunId('33333333-3333-4333-8333-333333333333');
const GOAL_ID = parseGoalId(RUN_ID);
const NODE_ID = parseNodeId(RUN_ID);
const CHANNEL_ID = parseSwarmChannelId('44444444-4444-4444-8444-444444444444');
const PANEL_ID = parseSwarmPanelId('88888888-8888-4888-8888-888888888888');
const VERDICT_ID = parseSwarmVerdictId('77777777-7777-4777-8777-777777777777');
const ACTIVITY_ID = parseActivityId('55555555-5555-4555-8555-555555555555');
const REQUEST_ID = parseRequestId('99999999-9999-4999-8999-999999999999');

const SCOPE: ForgeWorkspaceScope = {
  workspace_id: WORKSPACE_ID,
  workspace_revision: parseWorkspaceRevision(1),
  locator: {
    location_id: LOCATION_ID,
    expected_revision: parseLocationRevision(1),
    relative_root: '/tmp/heterarchy-round9-test',
  },
};

const REGISTERED_SCOPE: RegisteredWorkspaceScope = {
  workspaceId: WORKSPACE_ID,
  revision: parseScopeRevision(1),
  locationId: LOCATION_ID,
  locationRevision: parseLocationRevision(1),
  workspaceRevision: parseWorkspaceRevision(1),
  locator: `v1:${LOCATION_ID}:1:/tmp/heterarchy-round9-test`,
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
  if (raw === null) throw new Error('Expected JSON body');
  const parsed: unknown = JSON.parse(raw);
  if (!isPlainRecord(parsed)) throw new Error('Expected plain JSON object');
  return parsed;
}

function readRecordField(
  record: Readonly<Record<string, unknown>>,
  key: string,
): Readonly<Record<string, unknown>> {
  const val = record[key];
  if (!isPlainRecord(val)) throw new Error(`Expected record field: ${key}`);
  return val;
}

function makeSwarmRunStub(state: SwarmRun['state'] = 'ACTIVE', updatedAtMs = 1_000): SwarmRun {
  return {
    swarmRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    title: 'Round 9 Autonomous Swarm',
    mode: { kind: 'STANDALONE', hybridTarget: null },
    state,
    maxMembers: 4,
    maxSpawnDepth: 4,
    maxTotalTurns: 16,
    totalTurnsUsed: 0,
    requiredVerifierQuorum: 1,
    allowWorkerAllMention: false,
    baselineCommitOid: 'a'.repeat(40),
    baselineTreeBlake3Hex: 'b'.repeat(64),
    convergedCommitOid: state === 'SETTLED' ? 'a'.repeat(40) : null,
    convergedTreeBlake3Hex: state === 'SETTLED' ? 'b'.repeat(64) : null,
    convergedDiffDigestHex: state === 'SETTLED' ? 'c'.repeat(64) : null,
    stallNudgeCount: 0,
    settlementRequestId: null,
    revision: parseSwarmRevision(state === 'SETTLED' ? 2 : 1),
    excludedModels: [],
    createdAtMs: 1_000,
    updatedAtMs,
    replayed: false,
  };
}

describe('Round 9 non-DAG iterative Swarm loop & authoritative settlement', () => {
  it('runs verifier rejection -> worker repair -> verifier re-verify -> coordinator synthesis -> /verdicts + /converge (SETTLED) without stale Forge lease lookup', async () => {
    const now = Date.now();
    const controller = new AbortController();
    let profileSeq = 0;
    let boardSeq = 0;
    let forgeActivitiesCalled = false;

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
      readonly model: string;
      readonly reasoning: string;
      attemptEpoch: number;
      memberState: 'WAITING' | 'WAKE_QUEUED' | 'WORKING';
    }

    const profilesById = new Map<string, { readonly model: string; readonly reasoning: string }>();
    const members: MockMember[] = [];
    const dispatchOrder: string[] = [];
    const streamBySnapshotId = new Map<string, string>();
    const verdictCalls: Readonly<Record<string, unknown>>[] = [];
    const convergeCalls: Readonly<Record<string, unknown>>[] = [];
    const observedRunStates: string[] = [];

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

    const fakeFetch: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? init.body : null;

      if (url.includes('/forges/activities')) {
        forgeActivitiesCalled = true;
        return Promise.resolve(jsonResponse({ ok: true, result: { activities: [] } }));
      }
      if (url.endsWith('/diagnostics/console/cli')) {
        return Promise.resolve(
          jsonResponse({
            detected_at_ms: now,
            tools: [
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
        const model = typeof pref.preferredModel === 'string' ? pref.preferredModel : 'claude-opus-5-5';
        const reasoning = typeof pref.preferredReasoning === 'string' ? pref.preferredReasoning : 'high';
        profilesById.set(profileId, { model, reasoning });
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
              preferredModel: pref.preferredModel,
              preferredReasoning: pref.preferredReasoning,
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
            run: makeSwarmRunStub('ACTIVE', now),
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
        const prof = profilesById.get(profileId) ?? { model: 'claude-opus-5-5', reasoning: 'high' };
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
      if (url.endsWith(`/swarms/${RUN_ID}/verdicts`) && method === 'POST') {
        const req = parseJsonBody(body);
        verdictCalls.push(req);
        return Promise.resolve(
          jsonResponse({
            verdictId: VERDICT_ID,
            requestId: req.requestId,
            panelId: PANEL_ID,
            swarmRunId: RUN_ID,
            verifierMemberId: req.verifierMemberId,
            outcome: req.outcome,
            reviewedDiffDigestHex: req.reviewedDiffDigestHex,
            rationale: req.rationale,
            recordedAtMs: now + 100,
            replayed: false,
          }),
        );
      }
      if (url.endsWith(`/swarms/${RUN_ID}/converge`) && method === 'POST') {
        const req = parseJsonBody(body);
        convergeCalls.push(req);
        return Promise.resolve(
          jsonResponse({
            run: makeSwarmRunStub('SETTLED', now + 200),
            settled: true,
            gate: null,
          }),
        );
      }
      if (url.endsWith(`/swarms/${RUN_ID}`) && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            run: makeSwarmRunStub('ACTIVE', now),
            channels: [],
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
        if (member === undefined) return Promise.resolve(new Response('missing', { status: 404 }));
        member.attemptEpoch += 1;
        member.memberState = 'WAITING';
        const snapshotId = String(req.snapshotId);
        dispatchOrder.push(`${member.rosterName}#${String(member.attemptEpoch)}`);

        if (member.rosterName === 'coordinator' && member.attemptEpoch === 1) {
          streamBySnapshotId.set(
            snapshotId,
            [
              '[RESPONSE:agy] Plan with Claude Opus + Sonnet collaboration.',
              '```swarm-recruit',
              JSON.stringify({
                members: [
                  {
                    rosterName: 'worker-1',
                    role: 'worker',
                    model: 'claude-sonnet-5-5',
                    effect: 'high',
                    brief: 'Implement parser guard.',
                  },
                  {
                    rosterName: 'verifier-1',
                    role: 'verifier',
                    model: 'claude-opus-5-5',
                    effect: 'high',
                    brief: 'Audit parser guard.',
                  },
                ],
              }),
              '```',
              '[RESULT:agy] status=SUCCESS',
            ].join('\n'),
          );
        } else if (member.rosterName === 'worker-1' && member.attemptEpoch === 1) {
          streamBySnapshotId.set(snapshotId, '[RESPONSE:agy] Initial parser change done.\n[RESULT:agy] status=SUCCESS');
        } else if (member.rosterName === 'verifier-1' && member.attemptEpoch === 1) {
          streamBySnapshotId.set(
            snapshotId,
            '[RESPONSE:agy] [fix-needed] @worker-1 Missing empty-string guard on line 42.\n[RESULT:agy] status=SUCCESS',
          );
        } else if (member.rosterName === 'worker-1' && member.attemptEpoch === 2) {
          streamBySnapshotId.set(
            snapshotId,
            '[RESPONSE:agy] @verifier-1 Added empty-string guard and regression test.\n[RESULT:agy] status=SUCCESS',
          );
        } else if (member.rosterName === 'verifier-1' && member.attemptEpoch === 2) {
          streamBySnapshotId.set(
            snapshotId,
            '[RESPONSE:agy] VERDICT: PASS — guard and test verified cleanly.\n[RESULT:agy] status=SUCCESS',
          );
        } else {
          streamBySnapshotId.set(
            snapshotId,
            '[RESPONSE:agy] Final synthesis: defect repaired, verified, and ready.\n[RESULT:agy] status=SUCCESS',
          );
        }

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
            committedSnapshot: {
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
              resolvedEngine: 'agy',
              resolvedModel: member.model,
              resolvedReasoning: member.reasoning,
              rolePromptDigestHex: null,
              worktreePath: '/tmp/heterarchy-round9-test',
              leaseId: typeof req.leaseId === 'string' ? req.leaseId : 'lease-1',
              leaseRevision: 1,
              leaseExpiresAtMs: now + 60_000,
              mcpGrant: null,
              permissions: { allowWorkspaceWrite: true, allowLocalShell: true, allowNetwork: false },
              timeouts: { startupTimeoutMs: 15_000, executionTimeoutMs: 300_000, terminationGraceMs: 5_000 },
              committedAtMs: now,
            },
            supervision: {
              status: 'EXITED',
              ledger: {
                snapshotId,
                workspaceId: WORKSPACE_ID,
                goalId: GOAL_ID,
                dagRevision: 1,
                nodeId: NODE_ID,
                assignmentId: parseAssignmentId(member.memberId),
                attempt: member.attemptEpoch,
                state: { status: 'EXITED', ownership: null, exitCode: 0, unknownReason: null, observedAtMs: now },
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
        const text = streamBySnapshotId.get(match?.[1] ?? '');
        return Promise.resolve(text !== undefined ? sseResponse(match?.[1] ?? '', text) : new Response('not found', { status: 404 }));
      }
      return Promise.resolve(new Response(`unexpected ${method} ${url}`, { status: 404 }));
    };

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: fakeFetch,
    });

    const outcomes: { readonly name: string; readonly status: string; readonly detail: string | undefined }[] = [];
    await runComposerSwarm({
      client,
      scope: SCOPE,
      registeredScope: REGISTERED_SCOPE,
      mode: { kind: 'STANDALONE', hybridTarget: null },
      count: 4,
      autonomousCoordinator: true,
      provider: 'agy',
      modelId: 'claude-opus-5-5',
      effect: 'high',
      excludedModelIds: executionModelExclusions('claude', []),
      prompt: 'Main(gpt-6-astra/high) should fix parser defect with gpt-6-luna/max',
      observer: {
        onCreateRequested: () => undefined,
        onRun: (run) => {
          observedRunStates.push(run.state);
        },
        onSnapshot: () => undefined,
        onOutcome: (member, status, detail) => {
          outcomes.push({ name: member.rosterName, status, detail });
        },
      },
      signal: controller.signal,
    });

    expect(outcomes.filter((o) => o.status !== 'DONE')).toEqual([]);

    // Standalone autonomous Swarm skips stale Forge Writer Lease discovery
    expect(forgeActivitiesCalled).toBe(false);

    // True non-DAG repair + re-verify loop before synthesis
    expect(dispatchOrder).toEqual([
      'coordinator#1',
      'worker-1#1',
      'verifier-1#1',
      'worker-1#2',
      'verifier-1#2',
      'coordinator#2',
    ]);

    // Authoritative settlement (/verdicts -> /converge) with matching 64-char non-zero hex digest
    expect(verdictCalls).toHaveLength(1);
    expect(convergeCalls).toHaveLength(1);
    const rawVerdictDigest = verdictCalls[0]?.reviewedDiffDigestHex;
    const rawConvergeDigest = convergeCalls[0]?.convergedDiffDigestHex;
    const verdictDigest = typeof rawVerdictDigest === 'string' ? rawVerdictDigest : '';
    const convergeDigest = typeof rawConvergeDigest === 'string' ? rawConvergeDigest : '';
    expect(verdictDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(verdictDigest).not.toBe('0'.repeat(64));
    expect(convergeDigest).toBe(verdictDigest);
    expect(convergeCalls[0]?.targetState).toBe('SETTLED');
    expect(convergeCalls[0]?.stageCandidateOnly).toBe(false);
    expect(observedRunStates).toContain('SETTLED');
  });
});

describe('Round 9 Claude-only collaboration, prompt sanitizer, header split & DAG settlement projection', () => {
  it('promotes claude-opus-5-5 coordinator + claude-sonnet-5-5/opus workers in Claude-only mode and sanitizes stale GPT prescriptions outside code fences', () => {
    const claudeExclusions = executionModelExclusions('claude', []);
    const coord = resolveCoordinatorSelectionForExclusions('gpt-6.2-astra', 'xhigh', claudeExclusions);
    expect(coord.model.id).toBe('claude-opus-5-5');
    expect(coord.effect).toBe('high');

    const slots = reconcileAgentSlots(
      buildAutoAgentSlots(4, []),
      4,
      coord.model.id,
      coord.effect,
      claudeExclusions,
    );
    expect(slots[0]?.modelId).toBe('claude-opus-5-5');
    expect(slots[0]?.provider).toBe('claude');
    expect(slots.find((s) => s.role === 'WORKER')?.modelId).toBe('claude-sonnet-5-5');
    expect(slots.find((s) => s.role === 'VERIFIER')?.modelId).toBe('claude-opus-5-5');
    expect(slots.every((s) => s.provider === 'claude' || s.modelId.startsWith('agy/claude-'))).toBe(true);

    const rawPrompt = [
      'Route Main(gpt-6-astra/high) with Sol/xhigh review and gpt-6-luna/max implementation.',
      '```ts',
      'const legacyTestFixture = "gpt-6-astra/high";',
      '```',
    ].join('\n');
    const sanitized = sanitizePromptModelPrescriptions(rawPrompt, claudeExclusions, {
      coordinatorModelId: 'claude-opus-5-5',
      coordinatorEffect: 'high',
      workerModelId: 'claude-sonnet-5-5',
      verifierModelId: 'claude-opus-5-5',
    });
    expect(sanitized).toContain('[MODEL POLICY OVERRIDE]');
    expect(sanitized).toContain('claude-opus-5-5/high');
    expect(sanitized).toContain('claude-sonnet-5-5');
    // Code fence preserved verbatim
    expect(sanitized).toContain('const legacyTestFixture = "gpt-6-astra/high";');
    // Outside code fence, stale GPT prescriptions are gone
    const outsideFence = sanitized.split('```')[0] ?? '';
    expect(outsideFence).not.toMatch(/gpt-6|Sol\/xhigh|Luna\/max/i);
  });

  it('strictly separates Swarm vs DAG Studio header buttons while keeping neutral view flexible', () => {
    expect(
      resolveHeaderStudioToggleVisibility({
        centerView: 'thread',
        dagStudioOpen: false,
        swarmStudioOpen: true,
        activeThreadExecutionMode: 'swarm',
        hasActiveDagContext: false,
        hasActiveNativeSwarmContext: true,
      }),
    ).toEqual({ showDagToggle: false, showSwarmToggle: true });

    expect(
      resolveHeaderStudioToggleVisibility({
        centerView: 'thread',
        dagStudioOpen: true,
        swarmStudioOpen: false,
        activeThreadExecutionMode: 'dag',
        hasActiveDagContext: true,
        hasActiveNativeSwarmContext: false,
      }),
    ).toEqual({ showDagToggle: true, showSwarmToggle: false });

    expect(
      resolveHeaderStudioToggleVisibility({
        centerView: 'empty',
        dagStudioOpen: false,
        swarmStudioOpen: true,
        activeThreadExecutionMode: null,
        hasActiveDagContext: false,
        hasActiveNativeSwarmContext: false,
      }),
    ).toEqual({ showDagToggle: true, showSwarmToggle: true });
  });

  it('reconciles SETTLED backing SwarmRun into COMPLETED DAG history item with frozen endedAtMs', () => {
    const settledSwarm: SwarmRunView = {
      swarmRunId: RUN_ID,
      workspaceId: WORKSPACE_ID,
      title: '3-Wave Projected DAG',
      state: 'SETTLED',
      requiredVerifierQuorum: 1,
      totalTurnsUsed: 3,
      maxTotalTurns: 12,
      committedSeenWatermark: 3,
      members: [
        {
          memberId: 'm-1',
          rosterName: 'coordinator',
          roleKind: 'COORDINATOR',
          profileId: 'p-1',
          modelLabel: 'claude-opus-5-5 · high',
          memberState: 'WAITING',
          workspaceMode: 'INHERIT',
          worktreePath: null,
          committedSeenSeq: 3,
          inflightTargetSeq: 0,
          activeSnapshotId: null,
          latestSnapshotId: 's-1',
          turnsUsed: 1,
        },
        {
          memberId: 'm-2',
          rosterName: 'worker-1',
          roleKind: 'WORKER',
          profileId: 'p-2',
          modelLabel: 'claude-sonnet-5-5 · high',
          memberState: 'WAITING',
          workspaceMode: 'SHARE',
          worktreePath: null,
          committedSeenSeq: 3,
          inflightTargetSeq: 0,
          activeSnapshotId: null,
          latestSnapshotId: 's-2',
          turnsUsed: 1,
        },
        {
          memberId: 'm-3',
          rosterName: 'verifier-1',
          roleKind: 'VERIFIER',
          profileId: 'p-3',
          modelLabel: 'claude-opus-5-5 · high',
          memberState: 'WAITING',
          workspaceMode: 'INHERIT',
          worktreePath: null,
          committedSeenSeq: 3,
          inflightTargetSeq: 0,
          activeSnapshotId: null,
          latestSnapshotId: 's-3',
          turnsUsed: 1,
        },
      ],
      messages: [],
      verdicts: [],
      convergedCommitOid: 'a'.repeat(40),
      convergedTreeBlake3Hex: 'b'.repeat(64),
      convergedDiffDigestHex: 'c'.repeat(64),
      settlementId: null,
      settledFileCount: null,
      outboxSequence: null,
      timestampMs: 10_000,
      endedAtMs: 42_000,
    };

    const projected = projectOrchestrationWaveToDagState({
      dagState: { kind: 'none' },
      activeThreadSummary: {
        id: 't-dag',
        workspaceId: WORKSPACE_ID,
        goalId: null,
        swarmRunId: RUN_ID,
        kind: 'execution',
        executionMode: 'dag',
        title: '3-Wave Projected DAG',
        relativeAge: '방금',
        unread: false,
        branchName: 'main',
      },
      activeDraftTurn: null,
      resolvedActiveThread: null,
      swarmRun: settledSwarm,
      swarmHistory: [settledSwarm],
      getSwarmExecutionMode: () => 'dag',
      activeWorkspaceId: WORKSPACE_ID,
    });

    expect(projected).not.toBeNull();
    expect(projected?.dagRunItem.state).toBe('COMPLETED');
    expect(projected?.dagRunItem.endedAtMs).toBe(42_000);
    expect(projected?.dagProgress.canonical.status).toBe('settled');
  });
});
