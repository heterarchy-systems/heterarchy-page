import { describe, expect, it, vi } from 'vitest';
import { resolveDagExecutionModeForRun } from '../../src/shared/executionContracts';
import { i18n } from '../../src/renderer/i18n';
import {
  parseDagRunEventSeq,
  parseDagRunId,
  parseDagRunMemberId,
  parseDagRunRevision,
  parseLocationId,
  parseLocationRevision,
  parseProfileId,
  parseSnapshotId,
  parseWorkspaceId,
  parseWorkspaceRevision,
  type DagRunId,
  type WorkspaceId,
} from '../../src/shared/ids';
import {
  GatewayClient,
  GatewayHttpError,
  GatewayOfflineError,
} from '../../src/renderer/api/gatewayClient';
import {
  canResumeDagRun,
  executeStudioDagResume,
} from '../../src/renderer/api/resumeComposerDag';
import { classifyDagRunLifecycle } from '../../src/renderer/api/dagRunLifecycleAuthority';
import {
  mapWireMemberToComposerMember,
  watchDagRunUntilSettled,
} from '../../src/renderer/api/dagRunObserver';
import {
  formatDagRunStatusBadge,
  normalizeDagRunViewForDisplay,
} from '../../src/renderer/api/dagRunLiveSyncHelpers';
import { buildDagRetryLaunchPlan } from '../../src/renderer/components/center/dagRunAuthority';
import {
  buildFallbackExecutionActiveThread,
  extractCleanDagRunSummary,
} from '../../src/renderer/components/center/executionFlowCompletion';
import {
  dagRunStateLabelKey,
  resolveDagRunMemberDisplayState,
} from '../../src/renderer/components/common/dagRunStateLabels';
import type {
  ConsoleItemMeta,
  DagRun,
  DagRunEventsPage,
  DagRunInspection,
  DagRunMember,
} from '../../src/renderer/api/types';
import {
  inspectWorkspaceDagRunsBounded,
  reconcileInspectedDagRunThreads,
} from '../../src/renderer/api/workspaceDagRunLoader';
import {
  mergeWorkspaceDagRunSnapshot,
  observeTerminalWorkspaceDagRun,
} from '../../src/renderer/app/workspaceLoaders';
import type { RawWorkspaceDagRunsState } from '../../src/renderer/app/appContracts';
import {
  resolveDagRunExecutionState,
  type EffectiveDagNodeStatus,
} from '../../src/renderer/components/center/dagStageGraphLayout';
import type {
  DagNodeView,
  DagRunView,
} from '../../src/renderer/components/types/uiModels';

const WORKSPACE_ID: WorkspaceId = parseWorkspaceId('fa4d3418-6e8c-4ffe-8a6a-b645a7c20a34');
const OTHER_WORKSPACE_ID = parseWorkspaceId('a7f60162-337a-4d34-9b93-4f9cb3f2c0a7');

function makeDagRun(
  rawId: string,
  state: DagRun['state'],
  updatedAtMs: number,
  title = `Run ${rawId.slice(0, 8)}`,
): DagRun {
  return {
    dagRunId: parseDagRunId(rawId),
    workspaceId: WORKSPACE_ID,
    title,
    state,
    maxMembers: 4,
    maxSpawnDepth: 0,
    maxTotalTurns: 16,
    totalTurnsUsed: 1,
    requiredVerifierQuorum: 1,
    baselineCommitOid: 'a'.repeat(40),
    baselineTreeBlake3Hex: 'b'.repeat(64),
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    settlementRequestId: null,
    revision: parseDagRunRevision(1),
    createdAtMs: updatedAtMs - 1000,
    updatedAtMs,
    replayed: false,
  };
}

function makeInspection(run: DagRun): DagRunInspection {
  return {
    run,
    members: [],
    acceptanceCriteria: [],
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

describe('workspaceDagRunLoader & post-relaunch wave continuation', () => {
  it('preserves scoped terminal run state and snapshot membership across stale observations', () => {
    const runId = '410f3cdb-b928-54d9-8249-9a181106ea34';
    const sibling = makeDagRun('4ae48862-b68c-59a4-afde-6ff61c541278', 'ACTIVE', 2_000);
    const active = makeDagRun(runId, 'ACTIVE', 2_000);
    const terminal = { ...makeDagRun(runId, 'ABORTED', 3_000), revision: parseDagRunRevision(2) };
    const initial: RawWorkspaceDagRunsState = {
      status: 'loaded',
      workspaceId: WORKSPACE_ID,
      runs: [active, sibling],
      error: null,
    };
    expect(mergeWorkspaceDagRunSnapshot(initial, initial)).toBe(initial);
    const sameRevisionMetadataSnapshot: RawWorkspaceDagRunsState = {
      ...initial,
      runs: [{ ...active, title: 'Updated active title', updatedAtMs: 2_500 }, sibling],
    };
    expect(mergeWorkspaceDagRunSnapshot(initial, sameRevisionMetadataSnapshot).runs[0]).toMatchObject({
      title: 'Updated active title',
      updatedAtMs: 2_500,
    });

    const terminalObserved = observeTerminalWorkspaceDagRun(initial, terminal);
    expect(terminalObserved.runs.map((run) => run.dagRunId)).toEqual([active.dagRunId, sibling.dagRunId]);
    expect(terminalObserved.runs[0]).toMatchObject({ state: 'ABORTED', revision: terminal.revision });
    expect(terminalObserved.runs[1]).toBe(sibling);
    const unlistedTerminal = makeDagRun('11111111-1111-4111-8111-111111111111', 'ABORTED', 3_000);
    expect(observeTerminalWorkspaceDagRun(initial, unlistedTerminal)).toBe(initial);

    const newerOpenSnapshot: RawWorkspaceDagRunsState = {
      status: 'loaded',
      workspaceId: WORKSPACE_ID,
      runs: [{ ...active, revision: parseDagRunRevision(3), updatedAtMs: 4_000 }, sibling],
      error: null,
    };
    const reconciled = mergeWorkspaceDagRunSnapshot(terminalObserved, newerOpenSnapshot);
    expect(reconciled.runs[0]).toMatchObject({ state: 'ABORTED', revision: terminal.revision });
    expect(reconciled.runs[1]).toBe(sibling);
    expect(observeTerminalWorkspaceDagRun(reconciled, { ...active, state: 'HUMAN_REVIEW' })).toBe(reconciled);
    const newerActive: RawWorkspaceDagRunsState = {
      status: 'loaded',
      workspaceId: WORKSPACE_ID,
      runs: [{ ...active, revision: parseDagRunRevision(3), updatedAtMs: 4_000 }, sibling],
      error: null,
    };
    const olderTerminal = { ...terminal, revision: parseDagRunRevision(2) };
    expect(observeTerminalWorkspaceDagRun(newerActive, olderTerminal)).toBe(newerActive);

    const nextWorkspaceRun = { ...makeDagRun('11111111-1111-4111-8111-111111111111', 'ACTIVE', 5_000), workspaceId: OTHER_WORKSPACE_ID };
    const switched: RawWorkspaceDagRunsState = {
      status: 'loaded',
      workspaceId: OTHER_WORKSPACE_ID,
      runs: [nextWorkspaceRun],
      error: null,
    };
    expect(mergeWorkspaceDagRunSnapshot(reconciled, switched)).toEqual(switched);
    expect(observeTerminalWorkspaceDagRun(switched, terminal)).toBe(switched);
  });

  it('isolates a 503 failure on an old run, retries transient 503 on an active DAG run, and caps concurrency', async () => {
    const activeRun = makeDagRun(
      '410f3cdb-b928-54d9-8249-9a181106ea34',
      'ACTIVE',
      2_000,
      '토론 세션 장애 복구와 중복 없는 재개',
    );
    const brokenOldRun = makeDagRun('4ae48862-b68c-59a4-afde-6ff61c541278', 'ABORTED', 3_000);
    const deletedRun = makeDagRun('11111111-1111-4111-8111-111111111111', 'SETTLED', 4_000);
    const healthyOldRuns = [1, 2, 3, 4].map((idx) =>
      makeDagRun(
        `22222222-2222-4222-8222-22222222222${String(idx)}`,
        'SETTLED',
        1_000 + idx,
      ),
    );

    let inFlight = 0;
    let peakInFlight = 0;
    let activeRunAttempts = 0;
    const inspectedIds: string[] = [];

    const inspectDagRun = vi.fn(
      async (_wsId: WorkspaceId, runId: DagRunId): Promise<DagRunInspection> => {
        inspectedIds.push(runId);
        inFlight += 1;
        peakInFlight = Math.max(peakInFlight, inFlight);
        await new Promise((resolve) => globalThis.setTimeout(resolve, 10));
        inFlight -= 1;

        if (runId === brokenOldRun.dagRunId) {
          throw new GatewayHttpError(503, 'HTTP_503', 'Service Unavailable', true);
        }
        if (runId === activeRun.dagRunId) {
          activeRunAttempts += 1;
          if (activeRunAttempts === 1) {
            throw new GatewayHttpError(503, 'HTTP_503', 'Admission busy', true);
          }
          return makeInspection(activeRun);
        }
        const matched = healthyOldRuns.find((r) => r.dagRunId === runId) ?? activeRun;
        return makeInspection(matched);
      },
    );

    const listDagRunEvents = vi.fn(
      (): Promise<DagRunEventsPage> =>
        Promise.resolve({
          events: [],
          nextAfterSeq: null,
          hasMore: false,
        }),
    );

    const metaByKey = new Map<string, ConsoleItemMeta>([
      [
        `dag:${deletedRun.dagRunId}`,
        {
          itemKind: 'dag',
          itemId: deletedRun.dagRunId,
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

    const result = await inspectWorkspaceDagRunsBounded({
      client: { inspectDagRun, listDagRunEvents },
      workspaceId: WORKSPACE_ID,
      runs: [deletedRun, brokenOldRun, ...healthyOldRuns, activeRun],
      metaByKey,
      dismissedDagRunIds: new Set(),
      dismissedThreadIds: new Set(),
      concurrency: 2,
      retryDelayMs: 5,
    });

    expect(peakInFlight).toBeLessThanOrEqual(2);
    expect(inspectedIds).not.toContain(deletedRun.dagRunId);
    expect(activeRunAttempts).toBe(2);
    expect(result.at(0)?.runItem.dagRunId).toBe(activeRun.dagRunId);
    expect(result.map((entry) => entry.runItem.dagRunId)).not.toContain(brokenOldRun.dagRunId);
    expect(result).toHaveLength(1 + healthyOldRuns.length);
  });

  it('recovers parent discussion linkage from discussion planHistory when ConsoleItemMeta is absent and propagates total offline failure', async () => {
    const activeRun = makeDagRun(
      '410f3cdb-b928-54d9-8249-9a181106ea34',
      'ACTIVE',
      2_000,
      '# 목표 Raw Prompt',
    );
    const threads = reconcileInspectedDagRunThreads({
      workspaceId: WORKSPACE_ID,
      orderedInspected: [
        {
          runItem: activeRun,
          insp: makeInspection(activeRun),
          eventsPage: { events: [], nextAfterSeq: null, hasMore: false },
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
                  runId: activeRun.dagRunId,
                  executionMode: 'dag',
                  title: '토론 세션 장애 복구와 중복 없는 재개',
                },
              ],
            },
          ],
        },
      ],
      dismissedDagRunIds: new Set(),
      dismissedThreadIds: new Set(),
      formatRelativeAge: () => '방금 전',
    });

    expect(threads).toHaveLength(1);
    expect(threads[0]).toMatchObject({
      id: `exec-${activeRun.dagRunId}`,
      parentThreadId: 'disc-01a2123b-a2fa-7c22-aaf2-651886d7e5e0',
      executionMode: 'dag',
      status: 'running',
      title: '토론 세션 장애 복구와 중복 없는 재개',
    });

    await expect(
      inspectWorkspaceDagRunsBounded({
        client: {
          inspectDagRun: () =>
            Promise.reject(new GatewayOfflineError('http://127.0.0.1:7979', 'ECONNREFUSED')),
          listDagRunEvents: () =>
            Promise.resolve({
              events: [],
              nextAfterSeq: null,
              hasMore: false,
            }),
        },
        workspaceId: WORKSPACE_ID,
        runs: [activeRun],
        metaByKey: new Map(),
        dismissedDagRunIds: new Set(),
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

  it('surfaces newer or live unparented DAG runs despite a stale conv-workspace isDeleted tombstone', () => {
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
      execution_mode: 'dag',
    };

    const olderSettled = makeDagRun('33333333-3333-4333-8333-333333333331', 'SETTLED', 4_000);
    const hiddenThreads = reconcileInspectedDagRunThreads({
      workspaceId: WORKSPACE_ID,
      orderedInspected: [
        {
          runItem: olderSettled,
          insp: makeInspection(olderSettled),
          eventsPage: { events: [], nextAfterSeq: null, hasMore: false },
        },
      ],
      metaByKey: new Map([[convKey, staleTombstone]]),
      discussionSessions: [],
      dismissedDagRunIds: new Set(),
      dismissedThreadIds: new Set(),
      formatRelativeAge: () => '1분 전',
    });
    expect(hiddenThreads).toHaveLength(0);

    const newerCandidate = makeDagRun(
      'c5fcf6ce-58af-5929-9b5d-75086e42e627',
      'CANDIDATE_READY',
      9_000,
      'Multi-Party Discussion v0.2 DAG',
    );
    const visibleThreads = reconcileInspectedDagRunThreads({
      workspaceId: WORKSPACE_ID,
      orderedInspected: [
        {
          runItem: newerCandidate,
          insp: makeInspection(newerCandidate),
          eventsPage: { events: [], nextAfterSeq: null, hasMore: false },
        },
      ],
      metaByKey: new Map([[convKey, staleTombstone]]),
      discussionSessions: [],
      dismissedDagRunIds: new Set(),
      dismissedThreadIds: new Set([`conv-${WORKSPACE_ID}`]),
      formatRelativeAge: () => '방금 전',
    });
    expect(visibleThreads).toHaveLength(1);
    expect(visibleThreads[0]).toMatchObject({
      id: `conv-${WORKSPACE_ID}`,
      dagRunId: newerCandidate.dagRunId,
      title: 'Multi-Party Discussion v0.2 DAG',
    });
  });

  it('recovers passive observation across transient socket disconnect and observes turn completion + settlement', async () => {
    const run = makeDagRun('c5fcf6ce-58af-5929-9b5d-75086e42e627', 'ACTIVE', 10_000);
    const memberId = parseDagRunMemberId('77777777-7777-4777-8777-777777777777');
    const snapshotId = parseSnapshotId('88888888-8888-4888-8888-888888888888');
    const baseMember: DagRunMember = {
      memberId,
      dagRunId: run.dagRunId,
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
      committedSeenSeq: parseDagRunEventSeq(70),
      inflightTargetSeq: parseDagRunEventSeq(79),
      activeSnapshotId: snapshotId,
      attemptEpoch: 2,
      turnsUsed: 1,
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
      inspectDagRun: (): Promise<DagRunInspection> => {
        pollCount += 1;
        if (pollCount === 1) {
          return Promise.reject(new GatewayOfflineError('http://127.0.0.1:7979', 'socket hangup'));
        }
        const settledRun: DagRun = { ...run, state: 'SETTLED' };
        const finishedMember: DagRunMember = {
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
    } satisfies Pick<GatewayClient, 'inspectDagRun'>;

    await watchDagRunUntilSettled({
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
    const candidateReadyView: DagRunView = {
      dagRunId: 'dag-done-1',
      workspaceId: WORKSPACE_ID,
      title: 'Completed DAG Run',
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
      events: [],
      verdicts: [],
      convergedCommitOid: null,
      convergedTreeBlake3Hex: null,
      convergedDiffDigestHex: null,
      settlementId: null,
      settledFileCount: null,
      outboxSequence: null,
    };

    const normalized = normalizeDagRunViewForDisplay(candidateReadyView);
    expect(normalized.members[0]?.memberState).toBe('WAITING');
    expect(resolveDagRunMemberDisplayState(normalized.members[0]?.memberState ?? 'WAITING', true)).toBe('COMPLETED');
    expect(normalized.members[0]?.inflightTargetSeq).toBe(90);
    expect(normalized.members[1]?.memberState).toBe('SUSPENDED_QUOTA');
    expect(resolveDagRunMemberDisplayState('SUSPENDED_QUOTA', true)).toBe('SUSPENDED_QUOTA');
    expect(formatDagRunStatusBadge('CANDIDATE_READY', false).label).toBe('완료');
    expect(formatDagRunStatusBadge('SETTLED', false).label).toBe('완료');
    expect(formatDagRunStatusBadge('ABORTED', false).label).toBe('중단됨');

    const withEvents: DagRunView = {
      ...normalized,
      events: [
        {
          eventId: 'e-op',
          seq: 1,
          authorKind: 'MEMBER',
          authorName: 'operator',
          recipients: ['coordinator'],
          mentionsAll: false,
          body: '@coordinator\n다자 토론 시스템 v0.2 통합 구현',
          createdAtMs: 1_000,
        },
        {
          eventId: 'e-final',
          seq: 97,
          authorKind: 'MEMBER',
          authorName: 'verifier-1',
          recipients: ['coordinator'],
          mentionsAll: false,
          body: '@coordinator [done]\n[PLAN:codex] /bin/zsh -lc "cargo test"\n[RESPONSE:codex] 전체 검증 통과 및 정산 준비 완료',
          createdAtMs: 2_000,
        },
      ],
    };
    const summary = extractCleanDagRunSummary(withEvents);
    expect(summary).toEqual({
      author: 'verifier-1',
      sequence: 97,
      summaryText: '전체 검증 통과 및 정산 준비 완료',
    });

    const hydratedThread = buildFallbackExecutionActiveThread({
      dagRun: withEvents,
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
    });
    expect(hydratedThread.messages).toHaveLength(2);
    expect(hydratedThread.messages?.[0]?.orchestrationCard?.state).toBe('COMPLETED');
    expect(hydratedThread.messages?.[1]?.content).toBe('전체 검증 통과 및 정산 준비 완료');
    expect(hydratedThread.inlineProgress?.runState).toBe('COMPLETED');

    const withAuthoritativeSummary: DagRunView = {
      ...withEvents,
      events: [],
      terminalDisposition: 'DELIVERED',
      terminalSummary: '서버 정본 최종 종합 결론입니다.',
    };
    expect(extractCleanDagRunSummary(withAuthoritativeSummary)).toEqual({
      author: 'coordinator',
      sequence: 0,
      summaryText: '서버 정본 최종 종합 결론입니다.',
    });
  });

  it('handles REPLAN_REQUESTED and HUMAN_REVIEW lifecycle states across authority, observer, resume, DAG studio, and ko/en labels', async () => {
    const idleMembers: DagRunView['members'] = [
      {
        memberId: 'm-coord',
        rosterName: 'coordinator',
        roleKind: 'COORDINATOR',
        workspaceMode: 'INHERIT',
        worktreePath: '/tmp/wt',
        memberState: 'WAITING',
        profileId: 'prof-1',
        modelLabel: 'gpt-6.2-astra',
        committedSeenSeq: 5,
        inflightTargetSeq: 5,
        activeSnapshotId: null,
        turnsUsed: 2,
      },
    ];

    expect(
      classifyDagRunLifecycle({ state: 'REPLAN_REQUESTED', members: idleMembers, driverStatus: 'RUNNING' }),
    ).toBe('running');
    expect(
      classifyDagRunLifecycle({ state: 'HUMAN_REVIEW', members: idleMembers, driverStatus: 'PAUSED' }),
    ).toBe('needs_decision');
    expect(
      classifyDagRunLifecycle({ state: 'HUMAN_REVIEW', members: idleMembers, driverStatus: 'IDLE' }),
    ).toBe('needs_decision');

    expect(
      canResumeDagRun({
        dagRun: { state: 'HUMAN_REVIEW', members: idleMembers, driverStatus: 'IDLE' },
        isPaused: false,
        isLocallyDriving: false,
      }),
    ).toBe(true);
    expect(
      canResumeDagRun({
        dagRun: { state: 'HUMAN_REVIEW', members: idleMembers, driverStatus: 'RUNNING' },
        isPaused: false,
        isLocallyDriving: false,
      }),
    ).toBe(false);
    expect(
      canResumeDagRun({
        dagRun: { state: 'REPLAN_REQUESTED', members: idleMembers, driverStatus: 'RUNNING' },
        isPaused: false,
        isLocallyDriving: false,
      }),
    ).toBe(false);
    expect(
      canResumeDagRun({
        dagRun: { state: 'REPLAN_REQUESTED', members: idleMembers, driverStatus: 'PAUSED' },
        isPaused: false,
        isLocallyDriving: false,
      }),
    ).toBe(true);

    const dispositions: { readonly d: string; readonly summary: string }[] = [];
    const inspectMock = vi.fn<GatewayClient['inspectDagRun']>();
    const reviewRun = makeDagRun('66666666-6666-4666-8666-666666666661', 'HUMAN_REVIEW', 4_000);
    await watchDagRunUntilSettled({
      client: { inspectDagRun: inspectMock },
      workspaceId: WORKSPACE_ID,
      initialRun: reviewRun,
      initialMembers: [],
      initialComposerMembers: [],
      initialDriverStatus: 'PAUSED',
      initialTerminalSummary: 'Quiescence timeout reached; awaiting operator approval.',
      observer: {
        onCreateRequested: () => undefined,
        onRun: () => undefined,
        onSnapshot: () => undefined,
        onOutcome: () => undefined,
        onDisposition: (d, summary) => {
          dispositions.push({ d, summary });
        },
      },
      signal: new AbortController().signal,
      pollIntervalMs: 5,
    });
    expect(inspectMock).not.toHaveBeenCalled();
    expect(dispositions).toEqual([
      { d: 'NEEDS_USER_DECISION', summary: 'Quiescence timeout reached; awaiting operator approval.' },
    ]);

    const node = makeDagNode('n1', 1);
    const dagReview = resolveDagRunExecutionState({
      isRunAborted: false,
      isPaused: false,
      isSettled: false,
      isProjectedWaveRun: true,
      isDispatchingWave: false,
      currentRunState: 'ACTIVE',
      linkedDagRunState: 'HUMAN_REVIEW',
      totalNodes: 1,
      verifiedNodes: 0,
      runningNodes: 0,
      failedNodes: 0,
      stoppedNodes: 0,
      layers: [[node]],
      statusOf: () => 'pending',
    });
    expect(dagReview.isRunActive).toBe(false);
    expect(dagReview.isAwaitingWaveResume).toBe(true);
    expect(dagReview.inlineRunStatus.labelKey).toBe('dag.state.humanReview');
    expect(dagReview.retryTarget).not.toBeNull();

    const dagReplan = resolveDagRunExecutionState({
      isRunAborted: false,
      isPaused: false,
      isSettled: false,
      isProjectedWaveRun: true,
      isDispatchingWave: true,
      currentRunState: 'ACTIVE',
      linkedDagRunState: 'REPLAN_REQUESTED',
      totalNodes: 1,
      verifiedNodes: 0,
      runningNodes: 0,
      failedNodes: 0,
      stoppedNodes: 0,
      layers: [[node]],
      statusOf: () => 'pending',
    });
    expect(dagReplan.isRunActive).toBe(true);
    expect(dagReplan.inlineRunStatus.labelKey).toBe('dag.state.replanRequested');

    const prevLocale = i18n.language;
    try {
      await i18n.changeLanguage('ko');
      expect(formatDagRunStatusBadge('REPLAN_REQUESTED', false).label).toBe('재계획 요청');
      expect(formatDagRunStatusBadge('HUMAN_REVIEW', false).label).toBe('검토 대기');
      expect(i18n.t(dagRunStateLabelKey('HUMAN_REVIEW'))).toBe('검토 대기');

      await i18n.changeLanguage('en');
      expect(formatDagRunStatusBadge('REPLAN_REQUESTED', false).label).toBe('Replanning');
      expect(formatDagRunStatusBadge('HUMAN_REVIEW', false).label).toBe('Needs review');
      expect(i18n.t(dagRunStateLabelKey('REPLAN_REQUESTED'))).toBe('Replanning');
    } finally {
      await i18n.changeLanguage(prevLocale);
    }
  });

  it('prefers durable (executionPlan: GRAPH, staffingPolicy) across thread reconciliation, retry planning, and studio resume', async () => {
    const graphAutoRun: DagRun = {
      ...makeDagRun('77777777-7777-4777-8777-777777777701', 'ACTIVE', 5_000, 'Graph Auto Run'),
      executionPlan: 'GRAPH',
      staffingPolicy: 'AUTO',
    };
    const legacyDagRun: DagRun = makeDagRun(
      '77777777-7777-4777-8777-777777777703',
      'SETTLED',
      3_000,
      'Legacy Run',
    );

    const metaByKey = new Map<string, ConsoleItemMeta>([
      [
        `dag:${graphAutoRun.dagRunId}`,
        {
          itemKind: 'dag',
          itemId: graphAutoRun.dagRunId,
          workspaceId: WORKSPACE_ID,
          customTitle: null,
          isFavorite: false,
          isDeleted: false,
          updatedAtMs: 5_000,
          parent_item_id: 'disc-1',
          execution_mode: 'dag',
        },
      ],
      [
        `dag:${legacyDagRun.dagRunId}`,
        {
          itemKind: 'dag',
          itemId: legacyDagRun.dagRunId,
          workspaceId: WORKSPACE_ID,
          customTitle: null,
          isFavorite: false,
          isDeleted: false,
          updatedAtMs: 3_000,
          parent_item_id: 'disc-1',
          execution_mode: null,
        },
      ],
    ]);

    const threads = reconcileInspectedDagRunThreads({
      workspaceId: WORKSPACE_ID,
      orderedInspected: [graphAutoRun, legacyDagRun].map((runItem) => ({
        runItem,
        insp: makeInspection(runItem),
        eventsPage: { events: [], nextAfterSeq: null, hasMore: false },
      })),
      metaByKey,
      discussionSessions: [],
      dismissedDagRunIds: new Set(),
      dismissedThreadIds: new Set(),
      formatRelativeAge: () => 'now',
    });

    expect(threads.find((t) => t.dagRunId === graphAutoRun.dagRunId)?.executionMode).toBe('dag');
    expect(threads.find((t) => t.dagRunId === legacyDagRun.dagRunId)?.executionMode).toBe('dag');

    const baseDagRunView: DagRunView = {
      dagRunId: graphAutoRun.dagRunId,
      workspaceId: WORKSPACE_ID,
      title: 'Graph DAG Run',
      state: 'ACTIVE',
      executionPlan: 'GRAPH',
      staffingPolicy: 'MANUAL',
      maxMembers: 4,
      maxSpawnDepth: 2,
      requiredVerifierQuorum: 1,
      totalTurnsUsed: 1,
      maxTotalTurns: 16,
      committedSeenWatermark: 1,
      members: [],
      events: [],
      verdicts: [],
      convergedCommitOid: null,
      convergedTreeBlake3Hex: null,
      convergedDiffDigestHex: null,
      settlementId: null,
      settledFileCount: null,
      outboxSequence: null,
    };

    expect(
      resolveDagExecutionModeForRun({
        runId: baseDagRunView.dagRunId,
        activeRun: baseDagRunView,
        runHistory: [],
        threads: [{ dagRunId: baseDagRunView.dagRunId, executionMode: 'dag' }],
        drafts: [],
      }),
    ).toBe('dag');

    const singleCoordSlot = [
      {
        slotIndex: 0,
        rosterName: 'coordinator',
        role: 'COORDINATOR' as const,
        provider: 'codex' as const,
        modelId: 'gpt-6.2-astra',
        effect: 'high',
      },
    ];
    const manualRetry = buildDagRetryLaunchPlan({
      targetRunId: baseDagRunView.dagRunId,
      authoritativeDagRun: { ...baseDagRunView, executionPlan: 'GRAPH', staffingPolicy: 'MANUAL' },
      slots: singleCoordSlot,
      eventsPrompt: 'Manual single-slot DAG',
      existingDagMeta: undefined,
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
    expect(manualRetry.kind).toBe('ok');
    if (manualRetry.kind === 'ok') {
      expect(manualRetry.autonomousCoordinator).toBeUndefined();
      expect(manualRetry.count).toBe(1);
    }

    const autoRetry = buildDagRetryLaunchPlan({
      targetRunId: baseDagRunView.dagRunId,
      authoritativeDagRun: {
        ...baseDagRunView,
        executionPlan: 'GRAPH',
        staffingPolicy: 'AUTO',
        maxSpawnDepth: 0,
        maxMembers: 4,
      },
      slots: singleCoordSlot,
      eventsPrompt: 'Auto-staffed DAG',
      existingDagMeta: undefined,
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
    expect(autoRetry.kind).toBe('ok');
    if (autoRetry.kind === 'ok') {
      expect(autoRetry.autonomousCoordinator).toBe(true);
      expect(autoRetry.count).toBe(4);
    }

    const focusCalls: string[] = [];
    const coordId = parseDagRunMemberId('88888888-8888-4888-8888-888888888801');
    const snapId = parseSnapshotId('99999999-9999-4999-8999-999999999901');
    const resumedMember: DagRunMember = {
      memberId: coordId,
      dagRunId: graphAutoRun.dagRunId,
      workspaceId: WORKSPACE_ID,
      rosterName: 'coordinator',
      roleKind: 'COORDINATOR',
      parentMemberId: null,
      spawnDepth: 0,
      workspaceMode: 'INHERIT',
      worktreePath: '/tmp/wt',
      memberState: 'WORKING',
      identity: {
        profileId: parseProfileId('12121212-1212-4121-8121-121212121212'),
        participantId: '13131313-1313-4131-8131-131313131313',
        principal: { kind: 'direct_token', id: '13131313-1313-4131-8131-131313131313' },
      },
      committedSeenSeq: parseDagRunEventSeq(1),
      inflightTargetSeq: parseDagRunEventSeq(1),
      activeSnapshotId: snapId,
      latestSnapshotId: snapId,
      latestSnapshotAttempt: 1,
      attemptEpoch: 1,
      turnsUsed: 1,
      lastOutputCommitOid: null,
      lastOutputTreeBlake3Hex: null,
      createdAtMs: 1_000,
      updatedAtMs: 2_000,
    };
    const fakeResumeClient = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: () =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              run: { ...graphAutoRun, state: 'SETTLED' },
              members: [resumedMember],
              driverStatus: 'IDLE',
              terminalDisposition: 'DELIVERED',
              terminalSummary: null,
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        ),
    });

    await executeStudioDagResume({
      rawDagRunId: graphAutoRun.dagRunId,
      executionPlan: 'GRAPH',
      client: fakeResumeClient,
      scope: {
        workspace_id: WORKSPACE_ID,
        workspace_revision: parseWorkspaceRevision(1),
        locator: {
          location_id: parseLocationId('14141414-1414-4141-8141-141414141414'),
          expected_revision: parseLocationRevision(1),
          relative_root: '/tmp/wt',
        },
      },
      workspaceHostPath: '/tmp/wt',
      approvalMode: 'approve_for_me',
      excludedModelIds: [],
      acquireController: () => new AbortController(),
      releaseController: () => undefined,
      clearPausedRunId: () => undefined,
      onRefreshRun: () => undefined,
      onFocusMemberSnapshot: (memberId) => {
        focusCalls.push(memberId);
      },
      onOpenSnapshotStream: () => undefined,
      onError: (msg) => {
        throw new Error(`unexpected resume error: ${msg}`);
      },
    });
    expect(focusCalls).toEqual([coordId]);
  });
});
