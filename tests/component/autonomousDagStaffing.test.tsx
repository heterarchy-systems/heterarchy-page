import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
import { planAutonomousRecruitment } from '../../src/renderer/api/autonomousSwarmRecruit';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { runComposerSwarm } from '../../src/renderer/api/runComposerSwarm';
import type {
  DiscussionPlanHandoffResponse,
  ForgeWorkspaceScope,
  RegisteredWorkspaceScope,
  SwarmRun,
} from '../../src/renderer/api/types';
import {
  DiscussionHandoffPanel,
  type DiscussionHandoffDefaults,
  type DiscussionPlannedExecutionPayload,
} from '../../src/renderer/components/center/DiscussionHandoffPanel';
import {
  isDagCoordinatorAutonomousSlots,
  resolveNativeRunAutonomousFlags,
} from '../../src/renderer/components/center/dagNodeSubagentSlots';
import { buildDagRetryLaunchPlan } from '../../src/renderer/components/center/dagSwarmAuthority';
import {
  extractPromptFromDagBoardMessages,
  isDagExecutionSwarmRun,
  projectOrchestrationWaveToDagState,
} from '../../src/renderer/components/center/waveDagProjection';
import type { SwarmRunView } from '../../src/renderer/components/types/uiModels';
import { executionModelExclusions } from '../../src/renderer/config/executionModelMode';

afterEach(() => {
  cleanup();
});

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const LOCATION_ID = parseLocationId('22222222-2222-4222-8222-222222222222');
const RUN_ID = parseSwarmRunId('33333333-3333-4333-8333-333333333333');
const GOAL_ID = parseGoalId(RUN_ID);
const NODE_ID = parseNodeId(RUN_ID);
const CHANNEL_ID = parseSwarmChannelId('44444444-4444-4444-8444-444444444444');
const ACTIVITY_ID = parseActivityId('55555555-5555-4555-8555-555555555555');
const PANEL_ID = parseSwarmPanelId('88888888-8888-4888-8888-888888888888');
const VERDICT_ID = parseSwarmVerdictId('77777777-7777-4777-8777-777777777777');
const REQUEST_ID = parseRequestId('99999999-9999-4999-8999-999999999999');

const EIGHT_OF_TWELVE_EXCLUSIONS = [
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'claude-opus-5-5',
  'gpt-6.1-terra',
] as const;

const SCOPE: ForgeWorkspaceScope = {
  workspace_id: WORKSPACE_ID,
  workspace_revision: parseWorkspaceRevision(1),
  locator: {
    location_id: LOCATION_ID,
    expected_revision: parseLocationRevision(1),
    relative_root: '/tmp/heterarchy-autonomous-dag-test',
  },
};

const REGISTERED_SCOPE: RegisteredWorkspaceScope = {
  workspaceId: WORKSPACE_ID,
  revision: parseScopeRevision(1),
  locationId: LOCATION_ID,
  locationRevision: parseLocationRevision(1),
  workspaceRevision: parseWorkspaceRevision(1),
  locator: `v1:${LOCATION_ID}:1:/tmp/heterarchy-autonomous-dag-test`,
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

function makeSwarmRunStub(state: SwarmRun['state'] = 'ACTIVE', updatedAtMs = 1_000): SwarmRun {
  return {
    swarmRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    title: 'Autonomous 3-Wave DAG',
    mode: { kind: 'STANDALONE', hybridTarget: null },
    state,
    maxMembers: 4,
    maxSpawnDepth: 2,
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
    excludedModels: [...EIGHT_OF_TWELVE_EXCLUSIONS],
    createdAtMs: 1_000,
    updatedAtMs,
    replayed: false,
  };
}

describe('Autonomous 3-Wave DAG specialist staffing & DiscussionHandoffPanel defaults', () => {
  it('breaks Coordinator monoculture clones onto diverse specialists while preserving genuine top specialists and fallback synthesis', () => {
    const clonedFence = [
      'Stage 1 decomposition across parser, UI, and verification.',
      '```swarm-recruit',
      JSON.stringify({
        members: [
          { rosterName: 'worker-1', role: 'worker', model: 'gpt-6.2-astra', effect: 'high', brief: 'OWNED_FILES: src/a.ts' },
          { rosterName: 'worker-2', role: 'worker', model: 'gpt-6.2-astra', effect: 'high', brief: 'OWNED_FILES: src/b.ts' },
          { rosterName: 'verifier-1', role: 'verifier', model: 'gpt-6.2-astra', effect: 'high', brief: 'Verify both slices.' },
        ],
      }),
      '```',
    ].join('\n');

    const diversified = planAutonomousRecruitment({
      coordinatorResponse: clonedFence,
      originalPrompt: 'Implement parser and UI slices',
      maxMembers: 4,
      excludedModelIds: EIGHT_OF_TWELVE_EXCLUSIONS,
      coordinatorModelId: 'gpt-6.2-astra',
      coordinatorProvider: 'codex',
      coordinatorEffect: 'high',
    });
    expect(diversified.members.map((m) => `${m.rosterName}:${m.provider}:${m.modelId}:${m.effect}`)).toEqual([
      'worker-1:codex:gpt-6-luna:max',
      'worker-2:agy:gemini-4-carbon:high',
      'verifier-1:codex:gpt-6.2-sol:xhigh',
    ]);

    // When Coordinator IS already top-ranked specialist for a role (e.g. claude-opus-5-5 for VERIFIER in Claude-only pool),
    // monoculture override replaces only the suboptimal role (WORKER -> claude-sonnet-5-5) and preserves VERIFIER -> claude-opus-5-5.
    const claudeCloned = [
      '```swarm-recruit',
      JSON.stringify({
        members: [
          { rosterName: 'worker-1', role: 'worker', model: 'claude-opus-5-5', effect: 'high', brief: 'Implement slice' },
          { rosterName: 'verifier-1', role: 'verifier', model: 'claude-opus-5-5', effect: 'high', brief: 'Audit slice' },
        ],
      }),
      '```',
    ].join('\n');
    const claudePlan = planAutonomousRecruitment({
      coordinatorResponse: claudeCloned,
      originalPrompt: 'Claude-only execution',
      maxMembers: 3,
      excludedModelIds: executionModelExclusions('claude', []),
      coordinatorModelId: 'claude-opus-5-5',
      coordinatorProvider: 'agy',
      coordinatorEffect: 'high',
    });
    expect(claudePlan.members.map((m) => `${m.role}:${m.modelId}`)).toEqual([
      'worker:claude-sonnet-5-5',
      'verifier:claude-opus-5-5',
    ]);

    // Fallback when fence is omitted also selects diverse specialists from the 8/12 allowed pool
    const fallbackPlan = planAutonomousRecruitment({
      coordinatorResponse: '1. Implement src/a.ts\n2. Implement src/b.ts\n3. Verify all contracts.',
      originalPrompt: 'Implement feature',
      maxMembers: 4,
      excludedModelIds: EIGHT_OF_TWELVE_EXCLUSIONS,
      coordinatorModelId: 'gpt-6.2-astra',
      coordinatorProvider: 'codex',
      coordinatorEffect: 'high',
    });
    expect(fallbackPlan.usedFallback).toBe(true);
    expect(fallbackPlan.members.map((m) => `${m.rosterName}:${m.modelId}`)).toEqual([
      'worker-1:gpt-6-luna',
      'worker-2:gemini-4-carbon',
      'verifier-1:gpt-6.2-sol',
    ]);
  });

  it('runs autonomous 3-Wave DAG: admits only @coordinator initially, recruits diverse Stage 2/3 specialists, relays worker reports before Stage 3, and settles', async () => {
    const now = Date.now();
    const controller = new AbortController();
    let profileSeq = 0;
    let boardSeq = 0;
    let memberCountDuringStage1 = -1;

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

    const profilesById = new Map<string, { readonly engine: 'codex' | 'agy'; readonly model: string; readonly reasoning: string }>();
    const members: MockMember[] = [];
    const dispatchEvents: { readonly rosterName: string; readonly attempt: number; readonly boardSeqAtStart: number }[] = [];
    const postedMessages: { readonly authorMemberId: string | null; readonly body: string }[] = [];
    const streamBySnapshotId = new Map<string, string>();
    const createRunBodies: Readonly<Record<string, unknown>>[] = [];
    const verdictCalls: Readonly<Record<string, unknown>>[] = [];
    const convergeCalls: Readonly<Record<string, unknown>>[] = [];
    const observedRunStates: string[] = [];
    const observedMemberCounts: number[] = [];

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
        const model = typeof pref.preferredModel === 'string' ? pref.preferredModel : 'gpt-6.2-astra';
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
        createRunBodies.push(parseJsonBody(body));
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
        postedMessages.push({ authorMemberId: authorId, body: text });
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
        if (member === undefined) {
          return Promise.resolve(new Response('missing member', { status: 404 }));
        }
        member.attemptEpoch += 1;
        member.memberState = 'WAITING';
        const snapshotId = String(req.snapshotId);
        dispatchEvents.push({
          rosterName: member.rosterName,
          attempt: member.attemptEpoch,
          boardSeqAtStart: boardSeq,
        });

        if (member.rosterName === 'coordinator') {
          memberCountDuringStage1 = members.length;
          streamBySnapshotId.set(
            snapshotId,
            [
              '[RESPONSE:codex] Stage 1 DAG Decomposition: disjoint API + UI slices and independent gate verifier.',
              '```swarm-recruit',
              JSON.stringify({
                members: [
                  {
                    rosterName: 'worker-1',
                    role: 'worker',
                    model: 'gpt-6-luna',
                    effect: 'max',
                    allowSubagents: false,
                    brief: 'OWNED_FILES: src/api/sliceA.ts\nImplement API contract slice.',
                  },
                  {
                    rosterName: 'worker-2',
                    role: 'worker',
                    model: 'gemini-4-carbon',
                    effect: 'high',
                    allowSubagents: true,
                    brief: 'OWNED_FILES: src/ui/sliceB.tsx\nImplement UI binding slice.',
                  },
                  {
                    rosterName: 'verifier-1',
                    role: 'verifier',
                    model: 'gpt-6.2-sol',
                    effect: 'xhigh',
                    allowSubagents: false,
                    brief: 'Verify disjoint OWNED_FILES, preimage digests, and unit gates.',
                  },
                ],
              }),
              '```',
              '[RESULT:codex] status=SUCCESS',
            ].join('\n'),
          );
        } else if (member.rosterName === 'worker-1') {
          streamBySnapshotId.set(
            snapshotId,
            '[RESPONSE:codex] Completed src/api/sliceA.ts with passing unit test.\n[RESULT:codex] status=SUCCESS',
          );
        } else if (member.rosterName === 'worker-2') {
          streamBySnapshotId.set(
            snapshotId,
            '[RESPONSE:agy] Completed src/ui/sliceB.tsx with component check.\n[RESULT:agy] status=SUCCESS',
          );
        } else {
          streamBySnapshotId.set(
            snapshotId,
            '[RESPONSE:codex] VERDICT: PASS — both slices verified with zero overlap.\n[RESULT:codex] status=SUCCESS',
          );
        }

        const assignmentId = parseAssignmentId(member.memberId);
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
              assignmentId,
              attempt: member.attemptEpoch,
              activityId: typeof req.activityId === 'string' ? req.activityId : ACTIVITY_ID,
              profileId: member.profileId,
              profileRevision: parseProfileRevision(1),
              resolvedEngine: member.engine,
              resolvedModel: member.model,
              resolvedReasoning: member.reasoning,
              rolePromptDigestHex: null,
              worktreePath: '/tmp/heterarchy-autonomous-dag-test',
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
                assignmentId,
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
        const snapId = match?.[1] ?? '';
        const text = streamBySnapshotId.get(snapId);
        return Promise.resolve(
          text !== undefined ? sseResponse(snapId, text) : new Response('not found', { status: 404 }),
        );
      }
      return Promise.resolve(new Response(`unexpected ${method} ${url}`, { status: 404 }));
    };

    const client = new GatewayClient({
      baseUrl: 'https://gateway.example.com',
      fetchImpl: fakeFetch,
    });

    const outcomes: { readonly name: string; readonly status: string }[] = [];
    await runComposerSwarm({
      client,
      scope: SCOPE,
      registeredScope: REGISTERED_SCOPE,
      mode: { kind: 'STANDALONE', hybridTarget: null },
      count: 4,
      autonomousCoordinator: true,
      stagedDagWaves: true,
      excludedModelIds: EIGHT_OF_TWELVE_EXCLUSIONS,
      provider: 'codex',
      modelId: 'gpt-6.2-astra',
      effect: 'high',
      prompt: 'Build API and UI slices with 3-Wave DAG verification',
      observer: {
        onCreateRequested: () => undefined,
        onRun: (run, currentMembers) => {
          observedRunStates.push(run.state);
          observedMemberCounts.push(currentMembers.length);
        },
        onSnapshot: () => undefined,
        onOutcome: (member, status) => {
          outcomes.push({ name: member.rosterName, status });
        },
      },
      signal: controller.signal,
    });

    expect(outcomes.every((o) => o.status === 'DONE')).toBe(true);
    expect(createRunBodies[0]?.maxMembers).toBe(4);
    expect(createRunBodies[0]?.maxSpawnDepth).toBe(2);
    expect(createRunBodies[0]?.maxTotalTurns).toBe(16);
    expect(createRunBodies[0]?.requiredVerifierQuorum).toBe(1);

    // Stage 1 admitted ONLY @coordinator before recruiting Stage 2 & Stage 3 specialists
    expect(memberCountDuringStage1).toBe(1);
    expect(observedMemberCounts).toContain(1);
    expect(observedMemberCounts).toContain(4);
    expect(postedMessages[0]?.body).toContain('@coordinator\n');
    expect(postedMessages[0]?.body).toContain('[HETERARCHY DAG HARNESS CONTRACT] Autonomous 3-Wave Pipeline:');

    // Dynamically admitted diverse specialists across Codex & AGY
    expect(members.map((m) => `${m.rosterName}:${m.engine}:${m.model}:${m.reasoning}:${m.workspaceMode}`)).toEqual([
      'coordinator:codex:gpt-6.2-astra:high:inherit',
      'worker-1:codex:gpt-6-luna:max:share',
      'worker-2:agy:gemini-4-carbon:high:share',
      'verifier-1:codex:gpt-6.2-sol:xhigh:inherit',
    ]);

    // Stage 1 -> Stage 2 (parallel workers) -> worker reports relayed to @verifier-1 -> Stage 3 -> SETTLED
    expect(dispatchEvents).toHaveLength(4);
    expect(dispatchEvents[0]?.rosterName).toBe('coordinator');
    expect(
      dispatchEvents.slice(1, 3).map((d) => d.rosterName).sort(),
    ).toEqual(['worker-1', 'worker-2']);
    expect(dispatchEvents[3]?.rosterName).toBe('verifier-1');

    const relayedToVerifier = postedMessages.filter(
      (msg) =>
        msg.body.startsWith('@verifier-1\n') &&
        (msg.body.includes('sliceA.ts') || msg.body.includes('sliceB.tsx')),
    );
    expect(relayedToVerifier).toHaveLength(2);

    // Each Stage 2/3 member received its FULL `spec.brief` (`OWNED_FILES`) via individual `@<rosterName>` wakeup post
    expect(
      postedMessages.some(
        (msg) =>
          msg.body.startsWith('@worker-1\n') &&
          msg.body.includes('OWNED_FILES: src/api/sliceA.ts') &&
          msg.body.includes('Implement API contract slice.'),
      ),
    ).toBe(true);
    expect(
      postedMessages.some(
        (msg) =>
          msg.body.startsWith('@worker-2\n') &&
          msg.body.includes('OWNED_FILES: src/ui/sliceB.tsx') &&
          msg.body.includes('Implement UI binding slice.'),
      ),
    ).toBe(true);
    expect(
      postedMessages.some(
        (msg) =>
          msg.body.startsWith('@verifier-1\n') &&
          msg.body.includes('Verify disjoint OWNED_FILES, preimage digests, and unit gates.'),
      ),
    ).toBe(true);

    expect(verdictCalls).toHaveLength(1);
    expect(convergeCalls).toHaveLength(1);
    expect(convergeCalls[0]?.targetState).toBe('SETTLED');
    expect(observedRunStates).toContain('SETTLED');
  });

  it('keeps 1-node autonomous Stage 1 DAG pending during recruitment and preserves maxMembers + autonomousCoordinator on Stage 1 retry', () => {
    const stage1OnlySwarm: SwarmRunView = {
      swarmRunId: RUN_ID,
      workspaceId: WORKSPACE_ID,
      title: 'Autonomous Stage 1 Retry Check',
      state: 'ACTIVE',
      maxMembers: 4,
      maxSpawnDepth: 2,
      excludedModelIds: [...EIGHT_OF_TWELVE_EXCLUSIONS],
      requiredVerifierQuorum: 1,
      totalTurnsUsed: 1,
      maxTotalTurns: 16,
      committedSeenWatermark: 1,
      members: [
        {
          memberId: 'm-coord',
          rosterName: 'coordinator',
          roleKind: 'COORDINATOR',
          workspaceMode: 'INHERIT',
          worktreePath: null,
          memberState: 'WAITING',
          profileId: 'p-coord',
          cliEngine: 'codex',
          preferredModel: 'gpt-6.2-astra',
          preferredReasoning: 'high',
          modelLabel: 'gpt-6.2-astra · high',
          committedSeenSeq: 1,
          inflightTargetSeq: 1,
          activeSnapshotId: null,
          latestSnapshotId: 'snap-1',
          turnsUsed: 1,
        },
      ],
      messages: [
        {
          messageId: 'msg-1',
          sequence: 1,
          authorRosterName: 'operator',
          recipients: ['coordinator'],
          mentionsAll: false,
          body: [
            '@coordinator',
            'Implement disjoint API and UI modules',
            '',
            '[HETERARCHY DAG HARNESS CONTRACT] Autonomous 3-Wave Pipeline:',
            '- Stage 1 (@coordinator, read-only): analyze scope.',
          ].join('\n'),
          submittedAtMs: 1_000,
        },
      ],
      verdicts: [],
      convergedCommitOid: null,
      convergedTreeBlake3Hex: null,
      convergedDiffDigestHex: null,
      settlementId: null,
      settledFileCount: null,
      outboxSequence: null,
      timestampMs: 1_000,
    };

    // Mid-run after Turn 1 DONE (before Stage 2/3 admission): MUST stay ACTIVE / pending, NOT prematurely COMPLETED / settled!
    const midRunProjected = projectOrchestrationWaveToDagState({
      dagState: { kind: 'none' },
      activeThreadSummary: null,
      activeDraftTurn: {
        title: 'Autonomous Stage 1 Retry Check',
        executionMode: 'dag',
        swarmRunId: RUN_ID,
        awaitingReply: true,
      },
      resolvedActiveThread: null,
      swarmRun: stage1OnlySwarm,
      swarmHistory: [stage1OnlySwarm],
      getSwarmExecutionMode: () => 'dag',
      activeWorkspaceId: WORKSPACE_ID,
    });
    expect(midRunProjected?.dagRunItem.state).toBe('ACTIVE');
    expect(midRunProjected?.dagProgress.canonical.status).toBe('pending');

    // Recovering board prompt strips the Autonomous 3-Wave Pipeline suffix cleanly
    const recoveredPrompt = extractPromptFromDagBoardMessages(stage1OnlySwarm.messages);
    expect(recoveredPrompt).toBe('Implement disjoint API and UI modules');

    // Stage 2+ retry board messages with PRIOR_STAGE_MARKER are still recognized as DAG runs
    expect(
      isDagExecutionSwarmRun({
        ...stage1OnlySwarm,
        messages: [
          {
            messageId: 'msg-retry',
            sequence: 1,
            authorRosterName: 'operator',
            recipients: [],
            mentionsAll: true,
            body: '@all\nImplement disjoint API and UI modules\n\n[PRIOR VERIFIED STAGE CONTEXT — RESUMING FROM STAGE 2]\nStage 1 verified',
            submittedAtMs: 2_000,
          },
        ],
      }),
    ).toBe(true);

    // Stage 1 retry preserves count=4 (`maxMembers`) and `autonomousCoordinator: true` instead of collapsing to 1 manual node
    const retryPlan = buildDagRetryLaunchPlan({
      targetRunId: RUN_ID,
      authoritativeSwarm: stage1OnlySwarm,
      slots: [
        {
          slotIndex: 0,
          rosterName: 'coordinator',
          role: 'COORDINATOR',
          provider: 'codex',
          modelId: 'gpt-6.2-astra',
          effect: 'high',
          selectionMode: 'manual',
        },
      ],
      boardPrompt: recoveredPrompt,
      existingSwarmMeta: undefined,
      existingExecMeta: undefined,
      discussionSessions: [],
      activeThreadParentId: undefined,
      activeDraftParentId: undefined,
      activeDraftPrompt: undefined,
      activeThreadPrompt: undefined,
      activeThreadTitle: undefined,
      activeThreadFavorite: undefined,
      defaultExcludedModelIds: [],
    });
    expect(retryPlan.kind).toBe('ok');
    if (retryPlan.kind !== 'ok') {
      throw new Error('Expected ok retry plan');
    }
    expect(retryPlan.count).toBe(4);
    expect(retryPlan.autonomousCoordinator).toBe(true);
    expect(retryPlan.prompt).toBe('Implement disjoint API and UI modules');
    expect(
      resolveNativeRunAutonomousFlags({
        mode: 'dag',
        swarmModeKind: 'STANDALONE',
        startFromWaveIndex: 0,
        effectiveRunSlots: [
          {
            slotIndex: 0,
            rosterName: 'coordinator',
            role: 'COORDINATOR',
            provider: 'codex',
            modelId: 'gpt-6.2-astra',
            effect: 'high',
            selectionMode: 'manual',
          },
        ],
        count: retryPlan.count,
        forceAutonomousCoordinator: retryPlan.autonomousCoordinator,
      }),
    ).toEqual({ autonomousCoordinator: true, expectedDagMemberCount: 1 });
  });

  it('defaults DiscussionHandoffPanel dagAgentSlots to Coordinator-led auto mode and preserves downstream auto on count expansion', async () => {
    const user = userEvent.setup();
    const launchSpy = vi.fn<(payload: DiscussionPlannedExecutionPayload) => Promise<void>>(() =>
      Promise.resolve(),
    );

    const planDraft: DiscussionPlanHandoffResponse = {
      sessionId: 'disc-auto-dag-1',
      planId: 'plan-auto-dag-1',
      moderatorModel: 'gpt-6.2-astra',
      planTitle: 'Coordinator 자율 편성 DAG 계획',
      planPrompt: '## 실행 목표\n- 하위 Wave 전문가 모델을 자율 편성합니다.',
      recommendedMode: 'dag',
      citedPaths: ['src/renderer/api/runComposerSwarm.ts'],
      generatedAtMs: 1_795_000_010_000,
    };

    const defaults: DiscussionHandoffDefaults = {
      dagModelMode: 'mixed',
      swarmModelMode: 'mixed',
      dagAgentCount: 4,
      swarmAgentCount: 4,
      worktreeIsolated: true,
      dagExcludedModelIds: [...EIGHT_OF_TWELVE_EXCLUSIONS],
      swarmExcludedModelIds: [],
      dagAgentSlots: [],
      swarmAgentSlots: [],
      approvalMode: 'approve_for_me',
      selectedProfileId: null,
    };

    render(
      <DiscussionHandoffPanel
        sessionId="disc-auto-dag-1"
        planDraft={planDraft}
        stage="execution_setup"
        regenerating={false}
        errorMessage={null}
        activeWorkspaceName="heterarchy-page"
        attachedSkillIds={[]}
        skills={[]}
        skillPackages={[]}
        profiles={[]}
        defaults={defaults}
        onChangeStage={() => undefined}
        onRegeneratePlan={() => Promise.resolve()}
        onLaunchPlannedExecution={launchSpy}
        onDismiss={() => undefined}
      />,
    );

    const coordStrip = screen.getByTestId('discussion-handoff-coordinator-strip');
    expect(coordStrip.textContent).toContain('최대 4인 범위에서 Coordinator가 하위 단계 자율 편성');

    await user.click(within(coordStrip).getByTestId('discussion-handoff-model-pool-toggle'));
    expect(screen.getByTestId('discussion-handoff-model-pool-panel').textContent).toContain(
      '선택된 모델 풀 안에서 Coordinator가 하위 Wave의 역할·모델·추론 강도를 자율 편성합니다.',
    );

    await user.click(screen.getByTestId('discussion-handoff-slots-toggle'));
    const autoBtn = screen.getByTestId('discussion-handoff-auto-select-btn');
    expect(autoBtn.getAttribute('aria-pressed')).toBe('true');

    // Slot 1 is manual Coordinator (gpt-6.2-astra), while Slots 2..4 are auto specialists (NOT cloned Astra!)
    expect(screen.getByLabelText<HTMLSelectElement>('Slot 1 model').value).toBe('gpt-6.2-astra');
    expect(screen.getByLabelText<HTMLSelectElement>('Slot 2 model').value).toBe('gpt-6-luna');
    expect(screen.getByLabelText<HTMLSelectElement>('Slot 3 model').value).toBe('gemini-4-carbon');
    expect(screen.getByLabelText<HTMLSelectElement>('Slot 4 model').value).toBe('gpt-6.2-sol');

    // Expanding count 4 -> 5 keeps newly added slot in auto mode
    await user.click(screen.getByTestId('agent-count-option-5'));
    expect(screen.getByTestId('discussion-handoff-auto-select-btn').getAttribute('aria-pressed')).toBe('true');

    await user.click(screen.getByTestId('discussion-handoff-launch-button'));
    await waitFor(() => {
      expect(launchSpy).toHaveBeenCalledTimes(1);
    });
    const payload = launchSpy.mock.calls[0]?.[0];
    expect(payload).toBeDefined();
    if (payload === undefined) {
      throw new Error('Expected launch payload');
    }
    expect(payload.agentCount).toBe(5);
    expect(payload.agentSlots).toHaveLength(5);
    expect(payload.agentSlots[0]?.selectionMode).toBe('manual');
    expect(payload.agentSlots.slice(1).every((s) => s.selectionMode === 'auto')).toBe(true);
    expect(isDagCoordinatorAutonomousSlots(payload.agentSlots)).toBe(true);

    expect(
      resolveNativeRunAutonomousFlags({
        mode: 'dag',
        swarmModeKind: 'STANDALONE',
        startFromWaveIndex: undefined,
        effectiveRunSlots: payload.agentSlots,
        count: payload.agentCount,
      }),
    ).toEqual({ autonomousCoordinator: true, expectedDagMemberCount: 1 });

    expect(
      resolveNativeRunAutonomousFlags({
        mode: 'dag',
        swarmModeKind: 'STANDALONE',
        startFromWaveIndex: 1,
        effectiveRunSlots: payload.agentSlots,
        count: payload.agentCount,
      }),
    ).toEqual({ autonomousCoordinator: false, expectedDagMemberCount: 5 });
  });
});
