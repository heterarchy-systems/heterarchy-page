import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isPlainRecord } from '../../src/shared/decode';
import {
  parseLocationId,
  parseLocationRevision,
  parseProfileId,
  parseScopeRevision,
  parseSnapshotId,
  parseSwarmBoardSeq,
  parseSwarmChannelId,
  parseSwarmMemberId,
  parseSwarmRevision,
  parseSwarmRunId,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../src/shared/ids';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { runComposerSwarm } from '../../src/renderer/api/runComposerSwarm';
import type {
  DiscussionPlanHandoffResponse,
  ForgeWorkspaceScope,
  RegisteredWorkspaceScope,
  SwarmMember,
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

afterEach(() => {
  cleanup();
});

const WORKSPACE_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const LOCATION_ID = parseLocationId('22222222-2222-4222-8222-222222222222');
const RUN_ID = parseSwarmRunId('33333333-3333-4333-8333-333333333333');
const CHANNEL_ID = parseSwarmChannelId('44444444-4444-4444-8444-444444444444');
const COORD_ID = parseSwarmMemberId('55555555-5555-4555-8555-555555555501');
const WORKER_ID = parseSwarmMemberId('55555555-5555-4555-8555-555555555502');
const VERIFIER_ID = parseSwarmMemberId('55555555-5555-4555-8555-555555555503');
const SNAP_COORD = parseSnapshotId('66666666-6666-4666-8666-666666666601');
const SNAP_WORKER = parseSnapshotId('66666666-6666-4666-8666-666666666602');
const SNAP_VERIFIER = parseSnapshotId('66666666-6666-4666-8666-666666666603');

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

const EIGHT_OF_TWELVE_EXCLUSIONS = [
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'claude-opus-5-5',
  'gpt-6.1-terra',
] as const;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function makeWireMember(
  memberId: SwarmMember['memberId'],
  rosterName: string,
  roleKind: SwarmMember['roleKind'],
  memberState: SwarmMember['memberState'],
  turnsUsed: number,
  activeSnapshotId: SwarmMember['activeSnapshotId'],
  latestSnapshotId: SwarmMember['latestSnapshotId'],
  model: string,
  provider: 'codex' | 'agy' | 'claude',
): SwarmMember {
  return {
    memberId,
    swarmRunId: RUN_ID,
    workspaceId: WORKSPACE_ID,
    rosterName,
    roleKind,
    parentMemberId: roleKind === 'COORDINATOR' ? null : COORD_ID,
    spawnDepth: roleKind === 'COORDINATOR' ? 0 : 1,
    workspaceMode: roleKind === 'WORKER' ? 'SHARE' : 'INHERIT',
    worktreePath: '/tmp/heterarchy-autonomous-dag-test',
    memberState,
    identity: {
      profileId: parseProfileId('77777777-7777-4777-8777-777777777777'),
      participantId: '88888888-8888-4888-8888-888888888888',
      principal: { kind: 'direct_token', id: '88888888-8888-4888-8888-888888888888' },
    },
    executionPreference: {
      cliEngine: provider,
      preferredModel: model,
      preferredReasoning: 'high',
      capabilities: [],
      rolePromptDigestHex: null,
    },
    committedSeenSeq: parseSwarmBoardSeq(turnsUsed),
    inflightTargetSeq: parseSwarmBoardSeq(turnsUsed),
    activeSnapshotId,
    latestSnapshotId,
    latestSnapshotAttempt: latestSnapshotId !== null ? 1 : null,
    attemptEpoch: 1,
    turnsUsed,
    pingPongPeerId: null,
    pingPongStreak: 0,
    lastOutputCommitOid: null,
    lastOutputTreeBlake3Hex: null,
    createdAtMs: 1_000,
    updatedAtMs: 2_000,
  };
}

describe('Autonomous 3-Wave DAG specialist staffing & DiscussionHandoffPanel defaults', () => {
  it('launches autonomous 3-Wave DAG via single POST .../swarms/launch and passively observes Stage 1 -> Stage 2/3 expansion -> SETTLED', async () => {
    const httpCalls: { readonly method: string; readonly path: string; readonly body: unknown }[] = [];
    let inspectCount = 0;

    const baseRun: SwarmRun = {
      swarmRunId: RUN_ID,
      workspaceId: WORKSPACE_ID,
      title: 'Implement disjoint API and UI modules',
      mode: { kind: 'STANDALONE', hybridTarget: null },
      state: 'ACTIVE',
      maxMembers: 4,
      maxSpawnDepth: 2,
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
      excludedModels: [...EIGHT_OF_TWELVE_EXCLUSIONS],
      createdAtMs: 1_000,
      updatedAtMs: 1_000,
      replayed: false,
    };

    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const path = new URL(url).pathname;
        const method = (init?.method ?? 'GET').toUpperCase();
        const body: unknown = typeof init?.body === 'string' && init.body.length > 0 ? JSON.parse(init.body) : null;
        httpCalls.push({ method, path, body });

        if (path === '/diagnostics/console/cli') {
          return Promise.resolve(
            jsonResponse({
              tools: [
                {
                  tool: 'codex',
                  display_name: 'Codex',
                  configured_path: null,
                  effective_path: '/usr/bin/codex',
                  source: 'path',
                  detected_candidates: ['/usr/bin/codex'],
                  executable_valid: true,
                  version: '1.0.0',
                  login_state: 'logged_in',
                  login_detail: 'ok',
                  json_stream_mode: 'jsonl',
                  notes: [],
                },
              ],
              detected_at_ms: 1_000,
            }),
          );
        }
        if (path === `/diagnostics/console/workspaces/${WORKSPACE_ID}/swarms/launch`) {
          return Promise.resolve(
            jsonResponse(
              {
                run: baseRun,
                mainChannel: {
                  channelId: CHANNEL_ID,
                  swarmRunId: RUN_ID,
                  workspaceId: WORKSPACE_ID,
                  name: 'main',
                  purpose: null,
                  createdByMemberId: null,
                  createdAtMs: 1_000,
                },
                members: [
                  makeWireMember(COORD_ID, 'coordinator', 'COORDINATOR', 'WORKING', 0, SNAP_COORD, null, 'gpt-6.2-astra', 'codex'),
                ],
                driverStatus: 'RUNNING',
                replayed: false,
                registeredScope: {
                  workspaceId: WORKSPACE_ID,
                  locationId: LOCATION_ID,
                  locationRevision: 1,
                  workspaceRevision: 1,
                  locator: REGISTERED_SCOPE.locator,
                },
              },
              201,
            ),
          );
        }
        if (path === `/orchestrations/workspaces/${WORKSPACE_ID}/swarms/${RUN_ID}` && method === 'GET') {
          inspectCount += 1;
          if (inspectCount === 1) {
            return Promise.resolve(
              jsonResponse({
                run: { ...baseRun, totalTurnsUsed: 1, revision: parseSwarmRevision(2) },
                channels: [],
                members: [
                  makeWireMember(COORD_ID, 'coordinator', 'COORDINATOR', 'WAITING', 1, null, SNAP_COORD, 'gpt-6.2-astra', 'codex'),
                  makeWireMember(WORKER_ID, 'worker-1', 'WORKER', 'WORKING', 0, SNAP_WORKER, null, 'gpt-6-luna', 'codex'),
                  makeWireMember(VERIFIER_ID, 'verifier-1', 'VERIFIER', 'WAITING', 0, null, null, 'gpt-6.2-sol', 'codex'),
                ],
                subscriptions: [],
                pendingDoorbells: [],
                verificationPanel: null,
                verdicts: [],
                driverStatus: 'RUNNING',
              }),
            );
          }
          return Promise.resolve(
            jsonResponse({
              run: { ...baseRun, state: 'SETTLED', totalTurnsUsed: 3, revision: parseSwarmRevision(3) },
              channels: [],
              members: [
                makeWireMember(COORD_ID, 'coordinator', 'COORDINATOR', 'WAITING', 1, null, SNAP_COORD, 'gpt-6.2-astra', 'codex'),
                makeWireMember(WORKER_ID, 'worker-1', 'WORKER', 'WAITING', 1, null, SNAP_WORKER, 'gpt-6-luna', 'codex'),
                makeWireMember(VERIFIER_ID, 'verifier-1', 'VERIFIER', 'WAITING', 1, null, SNAP_VERIFIER, 'gpt-6.2-sol', 'codex'),
              ],
              subscriptions: [],
              pendingDoorbells: [],
              verificationPanel: null,
              verdicts: [],
              driverStatus: 'IDLE',
              terminalDisposition: 'DELIVERED',
            }),
          );
        }
        return Promise.resolve(jsonResponse({ messages: [], nextAfterSequence: null, hasMore: false }));
      },
    });

    const runHistory: { readonly state: SwarmRun['state']; readonly rosters: readonly string[] }[] = [];
    const seenSnapshots: string[] = [];
    const seenOutcomes: string[] = [];
    const dispositions: string[] = [];

    await runComposerSwarm({
      client,
      scope: SCOPE,
      registeredScope: REGISTERED_SCOPE,
      mode: { kind: 'STANDALONE', hybridTarget: null },
      count: 4,
      provider: 'codex',
      modelId: 'gpt-6.2-astra',
      effect: 'high',
      excludedModelIds: EIGHT_OF_TWELVE_EXCLUSIONS,
      stagedDagWaves: true,
      autonomousCoordinator: true,
      workspaceHostPath: '/tmp/heterarchy-autonomous-dag-test',
      prompt: 'Implement disjoint API and UI modules',
      pollIntervalMs: 5,
      signal: new AbortController().signal,
      observer: {
        onCreateRequested: () => undefined,
        onRun: (run, members) => {
          runHistory.push({ state: run.state, rosters: members.map((m) => m.rosterName) });
        },
        onSnapshot: (member, snapshotId) => {
          seenSnapshots.push(`${member.rosterName}:${snapshotId}`);
        },
        onOutcome: (member, status) => {
          seenOutcomes.push(`${member.rosterName}:${status}`);
        },
        onDisposition: (d) => {
          dispositions.push(d);
        },
      },
    });

    const launchCall = httpCalls.find((c) => c.path.endsWith('/swarms/launch'));
    expect(launchCall?.method).toBe('POST');
    expect(isPlainRecord(launchCall?.body) ? launchCall.body : null).toMatchObject({
      stagedDagWaves: true,
      autonomousCoordinator: true,
      count: 4,
      provider: 'codex',
      modelId: 'gpt-6.2-astra',
      effect: 'high',
      excludedModelIds: [...EIGHT_OF_TWELVE_EXCLUSIONS],
    });
    expect(httpCalls.some((c) => c.path.includes('/turns/dispatch') || c.path.includes('/members'))).toBe(false);
    expect(runHistory).toEqual([
      { state: 'ACTIVE', rosters: ['coordinator'] },
      { state: 'ACTIVE', rosters: ['coordinator', 'worker-1', 'verifier-1'] },
      { state: 'SETTLED', rosters: ['coordinator', 'worker-1', 'verifier-1'] },
    ]);
    expect(seenSnapshots).toEqual([
      `coordinator:${SNAP_COORD}`,
      `worker-1:${SNAP_WORKER}`,
      `verifier-1:${SNAP_VERIFIER}`,
    ]);
    expect(seenOutcomes).toEqual(['coordinator:DONE', 'worker-1:DONE', 'verifier-1:DONE']);
    expect(dispositions).toEqual(['DELIVERED']);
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

    const recoveredPrompt = extractPromptFromDagBoardMessages(stage1OnlySwarm.messages);
    expect(recoveredPrompt).toBe('Implement disjoint API and UI modules');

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

    expect(screen.getByLabelText<HTMLSelectElement>('Slot 1 모델').value).toBe('gpt-6.2-astra');
    expect(screen.getByLabelText<HTMLSelectElement>('Slot 2 모델').value).toBe('gpt-6-luna');
    expect(screen.getByLabelText<HTMLSelectElement>('Slot 3 모델').value).toBe('gemini-4-carbon');
    expect(screen.getByLabelText<HTMLSelectElement>('Slot 4 모델').value).toBe('gpt-6.2-sol');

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
