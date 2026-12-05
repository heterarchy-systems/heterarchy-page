import { describe, expect, it, vi } from 'vitest';
import { i18n } from '../../src/renderer/i18n';
import {
  parseProfileId,
  parseSnapshotId,
  parseSwarmBoardSeq,
  parseSwarmChannelId,
  parseSwarmMemberId,
  parseSwarmRevision,
  parseSwarmRunId,
  parseWorkspaceId,
  type SwarmRunId,
  type WorkspaceId,
} from '../../src/shared/ids';
import {
  GatewayHttpError,
  GatewayOfflineError,
  type GatewayClient,
} from '../../src/renderer/api/gatewayClient';
import {
  mapWireMemberToComposerMember,
  watchSwarmRunUntilSettled,
} from '../../src/renderer/api/swarmRunObserver';
import {
  formatSwarmRunStatusBadge,
  normalizeSwarmRunViewForDisplay,
} from '../../src/renderer/api/swarmLiveSyncHelpers';
import {
  buildFallbackExecutionActiveThread,
  extractCleanSwarmBoardSummary,
} from '../../src/renderer/components/center/executionFlowCompletion';
import { resolveSwarmMemberDisplayState } from '../../src/renderer/components/common/swarmStateLabels';
import type {
  ConsoleItemMeta,
  SwarmBoardPage,
  SwarmMember,
  SwarmRun,
  SwarmRunInspection,
} from '../../src/renderer/api/types';
import {
  inspectWorkspaceSwarmRunsBounded,
  reconcileInspectedSwarmThreads,
} from '../../src/renderer/api/workspaceSwarmLoader';
import {
  resolveDagRunExecutionState,
  type EffectiveDagNodeStatus,
} from '../../src/renderer/components/center/dagStageGraphLayout';
import type {
  DagNodeView,
  SwarmRunView,
} from '../../src/renderer/components/types/uiModels';

const WORKSPACE_ID: WorkspaceId = parseWorkspaceId('fa4d3418-6e8c-4ffe-8a6a-b645a7c20a34');

function makeSwarmRun(
  rawId: string,
  state: SwarmRun['state'],
  updatedAtMs: number,
  title = `Run ${rawId.slice(0, 8)}`,
): SwarmRun {
  return {
    swarmRunId: parseSwarmRunId(rawId),
    workspaceId: WORKSPACE_ID,
    title,
    mode: { kind: 'STANDALONE', hybridTarget: null },
    state,
    maxMembers: 4,
    maxSpawnDepth: 0,
    maxTotalTurns: 16,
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
    revision: parseSwarmRevision(1),
    createdAtMs: updatedAtMs - 1000,
    updatedAtMs,
    replayed: false,
  };
}

function makeInspection(run: SwarmRun): SwarmRunInspection {
  return {
    run,
    channels: [
      {
        channelId: parseSwarmChannelId('699a8688-763c-5520-a0f9-cb6e53517b38'),
        swarmRunId: run.swarmRunId,
        workspaceId: WORKSPACE_ID,
        name: 'main',
        purpose: null,
        createdByMemberId: null,
        createdAtMs: run.createdAtMs,
      },
    ],
    members: [],
    subscriptions: [],
    pendingDoorbells: [],
    verificationPanel: null,
    verdicts: [],
  };
}

function makeDagNode(nodeId: string, ordinal: number): DagNodeView {
  return {
    nodeId,
    ordinal,
    title: `@node-${String(ordinal)}`,
    objective: 'obj',
    acceptance: [],
    lifecycle: 'pending',
    lifecycleReason: null,
    status: 'pending',
    waitingOn: [],
    revision: 1,
    evidenceCount: 0,
    snapshotId: null,
  };
}

describe('workspaceSwarmLoader & post-relaunch wave continuation', () => {
  it('isolates a 503 failure on an old run, retries transient 503 on an active DAG run, and caps concurrency', async () => {
    const activeRun = makeSwarmRun(
      '410f3cdb-b928-54d9-8249-9a181106ea34',
      'ACTIVE',
      2_000,
      '토론 세션 장애 복구와 중복 없는 재개',
    );
    const brokenOldRun = makeSwarmRun('4ae48862-b68c-59a4-afde-6ff61c541278', 'ABORTED', 3_000);
    const deletedRun = makeSwarmRun('11111111-1111-4111-8111-111111111111', 'SETTLED', 4_000);
    const healthyOldRuns = [1, 2, 3, 4].map((idx) =>
      makeSwarmRun(
        `22222222-2222-4222-8222-22222222222${String(idx)}`,
        'SETTLED',
        1_000 + idx,
      ),
    );

    let inFlight = 0;
    let peakInFlight = 0;
    let activeRunAttempts = 0;
    const inspectedIds: string[] = [];

    const inspectSwarmRun = vi.fn(
      async (_wsId: WorkspaceId, runId: SwarmRunId): Promise<SwarmRunInspection> => {
        inspectedIds.push(runId);
        inFlight += 1;
        peakInFlight = Math.max(peakInFlight, inFlight);
        await new Promise((resolve) => globalThis.setTimeout(resolve, 10));
        inFlight -= 1;

        if (runId === brokenOldRun.swarmRunId) {
          throw new GatewayHttpError(503, 'HTTP_503', 'Service Unavailable', true);
        }
        if (runId === activeRun.swarmRunId) {
          activeRunAttempts += 1;
          if (activeRunAttempts === 1) {
            throw new GatewayHttpError(503, 'HTTP_503', 'Admission busy', true);
          }
          return makeInspection(activeRun);
        }
        const matched = healthyOldRuns.find((r) => r.swarmRunId === runId) ?? activeRun;
        return makeInspection(matched);
      },
    );

    const listSwarmMessages = vi.fn(
      (): Promise<SwarmBoardPage> =>
        Promise.resolve({
          messages: [],
          nextAfterSequence: null,
          hasMore: false,
        }),
    );

    const metaByKey = new Map<string, ConsoleItemMeta>([
      [
        `swarm:${deletedRun.swarmRunId}`,
        {
          itemKind: 'swarm',
          itemId: deletedRun.swarmRunId,
          workspaceId: WORKSPACE_ID,
          customTitle: null,
          isFavorite: false,
          isDeleted: true,
          updatedAtMs: 5_000,
          parent_item_id: null,
          execution_mode: 'dag',
        },
      ],
    ]);

    const result = await inspectWorkspaceSwarmRunsBounded({
      client: { inspectSwarmRun, listSwarmMessages },
      workspaceId: WORKSPACE_ID,
      runs: [deletedRun, brokenOldRun, ...healthyOldRuns, activeRun],
      metaByKey,
      dismissedSwarmRunIds: new Set(),
      dismissedThreadIds: new Set(),
      concurrency: 2,
      retryDelayMs: 5,
    });

    expect(peakInFlight).toBeLessThanOrEqual(2);
    expect(inspectedIds).not.toContain(deletedRun.swarmRunId);
    expect(activeRunAttempts).toBe(2);
    expect(result.at(0)?.runItem.swarmRunId).toBe(activeRun.swarmRunId);
    expect(result.map((entry) => entry.runItem.swarmRunId)).not.toContain(brokenOldRun.swarmRunId);
    expect(result).toHaveLength(1 + healthyOldRuns.length);
  });

  it('recovers parent discussion linkage from discussion planHistory when ConsoleItemMeta is absent and propagates total offline failure', async () => {
    const activeRun = makeSwarmRun(
      '410f3cdb-b928-54d9-8249-9a181106ea34',
      'ACTIVE',
      2_000,
      '# 목표 Raw Prompt',
    );
    const threads = reconcileInspectedSwarmThreads({
      workspaceId: WORKSPACE_ID,
      orderedInspected: [
        {
          runItem: activeRun,
          insp: makeInspection(activeRun),
          board: { messages: [], nextAfterSequence: null, hasMore: false },
        },
      ],
      metaByKey: new Map(),
      discussionSessions: [
        {
          sessionId: 'disc-01a2123b-a2fa-7c22-aaf2-651886d7e5e0',
          planHistory: [
            {
              planTitle: '토론 세션 장애 복구와 중복 없는 재개',
              launches: [
                {
                  runId: activeRun.swarmRunId,
                  executionMode: 'dag',
                  title: '토론 세션 장애 복구와 중복 없는 재개',
                },
              ],
            },
          ],
        },
      ],
      dismissedSwarmRunIds: new Set(),
      dismissedThreadIds: new Set(),
      formatRelativeAge: () => '방금 전',
    });

    expect(threads).toHaveLength(1);
    expect(threads[0]).toMatchObject({
      id: `exec-${activeRun.swarmRunId}`,
      parentThreadId: 'disc-01a2123b-a2fa-7c22-aaf2-651886d7e5e0',
      executionMode: 'dag',
      status: 'running',
      title: '토론 세션 장애 복구와 중복 없는 재개',
    });

    await expect(
      inspectWorkspaceSwarmRunsBounded({
        client: {
          inspectSwarmRun: () =>
            Promise.reject(new GatewayOfflineError('http://127.0.0.1:7979', 'ECONNREFUSED')),
          listSwarmMessages: () =>
            Promise.resolve({
              messages: [],
              nextAfterSequence: null,
              hasMore: false,
            }),
        },
        workspaceId: WORKSPACE_ID,
        runs: [activeRun],
        metaByKey: new Map(),
        dismissedSwarmRunIds: new Set(),
        dismissedThreadIds: new Set(),
        retryDelayMs: 1,
      }),
    ).rejects.toBeInstanceOf(GatewayOfflineError);
  });

  it('distinguishes live wave execution from post-relaunch inter-wave stall and surfaces Stage 2 resume target', () => {
    const coord = makeDagNode('coord-1', 1);
    const worker1 = makeDagNode('worker-1', 2);
    const verifier1 = makeDagNode('verifier-1', 3);
    const layers = [[coord], [worker1], [verifier1]];

    const statusById = new Map<string, EffectiveDagNodeStatus>([
      ['coord-1', 'verified'],
      ['worker-1', 'pending'],
      ['verifier-1', 'pending'],
    ]);

    const stalledAfterRestart = resolveDagRunExecutionState({
      isRunAborted: false,
      isPaused: false,
      isSettled: false,
      isProjectedWaveRun: true,
      isDispatchingWave: false,
      currentRunState: 'ACTIVE',
      totalNodes: 3,
      verifiedNodes: 1,
      runningNodes: 0,
      failedNodes: 0,
      stoppedNodes: 0,
      layers,
      statusOf: (n) => statusById.get(n.nodeId) ?? 'pending',
    });
    expect(stalledAfterRestart.isRunActive).toBe(false);
    expect(stalledAfterRestart.isAwaitingWaveResume).toBe(true);
    expect(i18n.t(stalledAfterRestart.inlineRunStatus.labelKey)).toBe('다음 단계 대기');
    expect(stalledAfterRestart.retryTarget).toEqual({ waveIndex: 1, nodeId: 'worker-1' });

    const stillRunningCoordinator = resolveDagRunExecutionState({
      isRunAborted: false,
      isPaused: false,
      isSettled: false,
      isProjectedWaveRun: true,
      isDispatchingWave: false,
      currentRunState: 'ACTIVE',
      totalNodes: 3,
      verifiedNodes: 0,
      runningNodes: 1,
      failedNodes: 0,
      stoppedNodes: 0,
      layers,
      statusOf: (n) => (n.nodeId === 'coord-1' ? 'running' : 'pending'),
    });
    expect(stillRunningCoordinator.isRunActive).toBe(true);
    expect(stillRunningCoordinator.isAwaitingWaveResume).toBe(false);
    expect(stillRunningCoordinator.retryTarget).toBeNull();
  });

  it('surfaces newer or live unparented Swarm runs despite a stale conv-workspace isDeleted tombstone', () => {
    const convKey = `thread:conv-${WORKSPACE_ID}`;
    const staleTombstone: ConsoleItemMeta = {
      itemKind: 'thread',
      itemId: `conv-${WORKSPACE_ID}`,
      workspaceId: WORKSPACE_ID,
      customTitle: null,
      isFavorite: false,
      isDeleted: true,
      updatedAtMs: 5_000,
      parent_item_id: null,
      execution_mode: 'swarm',
    };

    const olderSettled = makeSwarmRun('33333333-3333-4333-8333-333333333331', 'SETTLED', 4_000);
    const hiddenThreads = reconcileInspectedSwarmThreads({
      workspaceId: WORKSPACE_ID,
      orderedInspected: [
        {
          runItem: olderSettled,
          insp: makeInspection(olderSettled),
          board: { messages: [], nextAfterSequence: null, hasMore: false },
        },
      ],
      metaByKey: new Map([[convKey, staleTombstone]]),
      discussionSessions: [],
      dismissedSwarmRunIds: new Set(),
      dismissedThreadIds: new Set(),
      formatRelativeAge: () => '1분 전',
    });
    expect(hiddenThreads).toHaveLength(0);

    const newerCandidate = makeSwarmRun(
      'c5fcf6ce-58af-5929-9b5d-75086e42e627',
      'CANDIDATE_READY',
      9_000,
      'Multi-Party Discussion v0.2 Swarm',
    );
    const visibleThreads = reconcileInspectedSwarmThreads({
      workspaceId: WORKSPACE_ID,
      orderedInspected: [
        {
          runItem: newerCandidate,
          insp: makeInspection(newerCandidate),
          board: { messages: [], nextAfterSequence: null, hasMore: false },
        },
      ],
      metaByKey: new Map([[convKey, staleTombstone]]),
      discussionSessions: [],
      dismissedSwarmRunIds: new Set(),
      dismissedThreadIds: new Set([`conv-${WORKSPACE_ID}`]),
      formatRelativeAge: () => '방금 전',
    });
    expect(visibleThreads).toHaveLength(1);
    expect(visibleThreads[0]).toMatchObject({
      id: `conv-${WORKSPACE_ID}`,
      swarmRunId: newerCandidate.swarmRunId,
      title: 'Multi-Party Discussion v0.2 Swarm',
    });
  });

  it('recovers passive observation across transient socket disconnect and observes turn completion + settlement', async () => {
    const run = makeSwarmRun('c5fcf6ce-58af-5929-9b5d-75086e42e627', 'ACTIVE', 10_000);
    const memberId = parseSwarmMemberId('77777777-7777-4777-8777-777777777777');
    const snapshotId = parseSnapshotId('88888888-8888-4888-8888-888888888888');
    const baseMember: SwarmMember = {
      memberId,
      swarmRunId: run.swarmRunId,
      workspaceId: WORKSPACE_ID,
      rosterName: 'worker-4',
      roleKind: 'WORKER',
      parentMemberId: null,
      spawnDepth: 1,
      workspaceMode: 'SHARE',
      worktreePath: null,
      memberState: 'WORKING',
      identity: {
        participantId: '11111111-1111-4111-8111-111111111111',
        profileId: parseProfileId('99999999-9999-4999-8999-999999999999'),
        principal: { kind: 'direct_token', id: '11111111-1111-4111-8111-111111111111' },
      },
      committedSeenSeq: parseSwarmBoardSeq(70),
      inflightTargetSeq: parseSwarmBoardSeq(79),
      activeSnapshotId: snapshotId,
      attemptEpoch: 2,
      turnsUsed: 1,
      pingPongPeerId: null,
      pingPongStreak: 0,
      lastOutputCommitOid: null,
      lastOutputTreeBlake3Hex: null,
      createdAtMs: 1_000,
      updatedAtMs: 2_000,
    };

    let pollCount = 0;
    const snapshots: string[] = [];
    const outcomes: string[] = [];
    const dispositions: string[] = [];
    const client = {
      inspectSwarmRun: (): Promise<SwarmRunInspection> => {
        pollCount += 1;
        if (pollCount === 1) {
          return Promise.reject(new GatewayOfflineError('http://127.0.0.1:7979', 'socket hangup'));
        }
        const settledRun: SwarmRun = { ...run, state: 'SETTLED' };
        const finishedMember: SwarmMember = {
          ...baseMember,
          memberState: 'WAITING',
          activeSnapshotId: null,
          latestSnapshotId: snapshotId,
          turnsUsed: 2,
        };
        return Promise.resolve({
          ...makeInspection(settledRun),
          members: [finishedMember],
          driverStatus: 'IDLE',
          terminalDisposition: 'DELIVERED',
        });
      },
      listSwarmMessages: () => Promise.resolve({ messages: [], nextAfterSequence: null, hasMore: false }),
    } satisfies Pick<GatewayClient, 'inspectSwarmRun' | 'listSwarmMessages'>;

    await watchSwarmRunUntilSettled({
      client,
      workspaceId: WORKSPACE_ID,
      initialRun: run,
      initialMembers: [baseMember],
      initialComposerMembers: [mapWireMemberToComposerMember(baseMember)],
      initialDriverStatus: 'RUNNING',
      pollIntervalMs: 5,
      signal: new AbortController().signal,
      observer: {
        onCreateRequested: () => undefined,
        onRun: () => undefined,
        onSnapshot: (_m, snap) => {
          snapshots.push(snap);
        },
        onOutcome: (_m, status) => {
          outcomes.push(status);
        },
        onDisposition: (d) => {
          dispositions.push(d);
        },
      },
    });
    expect(pollCount).toBe(2);
    expect(snapshots).toEqual([snapshotId]);
    expect(outcomes).toEqual(['DONE']);
    expect(dispositions).toEqual(['DELIVERED']);
  });

  it('quiesces stale WAKE_QUEUED/WORKING members on completed runs while preserving SUSPENDED_QUOTA', () => {
    const candidateReadyView: SwarmRunView = {
      swarmRunId: 'swarm-done-1',
      workspaceId: WORKSPACE_ID,
      title: 'Completed Swarm',
      state: 'CANDIDATE_READY',
      requiredVerifierQuorum: 1,
      totalTurnsUsed: 28,
      maxTotalTurns: 28,
      committedSeenWatermark: 97,
      members: [
        {
          memberId: 'm-coord',
          rosterName: 'coordinator',
          roleKind: 'COORDINATOR',
          workspaceMode: 'INHERIT',
          worktreePath: null,
          memberState: 'WAKE_QUEUED',
          profileId: 'prof-1',
          modelLabel: 'gpt-6-astra',
          committedSeenSeq: 90,
          inflightTargetSeq: 97,
          activeSnapshotId: null,
          turnsUsed: 5,
        },
        {
          memberId: 'm-worker',
          rosterName: 'worker-1',
          roleKind: 'WORKER',
          workspaceMode: 'SHARE',
          worktreePath: '/tmp/wt',
          memberState: 'SUSPENDED_QUOTA',
          profileId: 'prof-2',
          modelLabel: 'gpt-6.1-sol',
          committedSeenSeq: 85,
          inflightTargetSeq: 88,
          activeSnapshotId: null,
          turnsUsed: 4,
        },
      ],
      messages: [],
      verdicts: [],
      convergedCommitOid: null,
      convergedTreeBlake3Hex: null,
      convergedDiffDigestHex: null,
      settlementId: null,
      settledFileCount: null,
      outboxSequence: null,
    };

    const normalized = normalizeSwarmRunViewForDisplay(candidateReadyView);
    expect(normalized.members[0]?.memberState).toBe('WAITING');
    expect(resolveSwarmMemberDisplayState(normalized.members[0]?.memberState ?? 'WAITING', true)).toBe('COMPLETED');
    expect(normalized.members[0]?.inflightTargetSeq).toBe(90);
    expect(normalized.members[1]?.memberState).toBe('SUSPENDED_QUOTA');
    expect(resolveSwarmMemberDisplayState('SUSPENDED_QUOTA', true)).toBe('SUSPENDED_QUOTA');
    expect(formatSwarmRunStatusBadge('CANDIDATE_READY', false).label).toBe('완료');
    expect(formatSwarmRunStatusBadge('SETTLED', false).label).toBe('완료');
    // The badge and the Studio/Live run-state labels share one table; no raw protocol code leaks.
    expect(formatSwarmRunStatusBadge('ABORTED', false).label).toBe('중단');

    const withBoard: SwarmRunView = {
      ...normalized,
      messages: [
        {
          messageId: 'm-op',
          sequence: 1,
          authorRosterName: 'operator',
          recipients: ['coordinator'],
          mentionsAll: false,
          body: '@coordinator\n다자 토론 시스템 v0.2 통합 구현',
          submittedAtMs: 1_000,
        },
        {
          messageId: 'm-final',
          sequence: 97,
          authorRosterName: 'verifier-1',
          recipients: ['coordinator'],
          mentionsAll: false,
          body: '@coordinator [done]\n[PLAN:codex] /bin/zsh -lc "cargo test"\n[RESPONSE:codex] 전체 검증 통과 및 정산 준비 완료',
          submittedAtMs: 2_000,
        },
      ],
    };
    const summary = extractCleanSwarmBoardSummary(withBoard);
    expect(summary).toEqual({
      author: 'verifier-1',
      sequence: 97,
      summaryText: '전체 검증 통과 및 정산 준비 완료',
    });

    const hydratedThread = buildFallbackExecutionActiveThread({
      swarmRun: withBoard,
      dagState: { kind: 'none' },
      selectedDagNode: null,
      diffFiles: [],
      stream: {
        streamKey: 's1',
        snapshotId: null,
        text: '',
        offset: 0,
        isCompleted: true,
        isStreaming: false,
        statusLabel: 'COMPLETED',
        errorMessage: null,
      },
      getSwarmExecutionMode: () => 'swarm',
    });
    expect(hydratedThread.messages).toHaveLength(2);
    expect(hydratedThread.messages?.[0]?.orchestrationCard?.state).toBe('COMPLETED');
    expect(hydratedThread.messages?.[1]?.content).toBe('전체 검증 통과 및 정산 준비 완료');
    expect(hydratedThread.inlineProgress?.swarmState).toBe('COMPLETED');

    const withAuthoritativeSummary: SwarmRunView = {
      ...withBoard,
      messages: [],
      terminalDisposition: 'DELIVERED',
      terminalSummary: '서버 정본 최종 종합 결론입니다.',
    };
    expect(extractCleanSwarmBoardSummary(withAuthoritativeSummary)).toEqual({
      author: 'coordinator',
      sequence: 0,
      summaryText: '서버 정본 최종 종합 결론입니다.',
    });
  });
});
