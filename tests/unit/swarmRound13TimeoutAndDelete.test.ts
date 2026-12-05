import { describe, expect, it, vi } from 'vitest';
import {
  parseSwarmRunId,
  parseWorkspaceId,
  type SwarmRunId,
  type WorkspaceId,
} from '../../src/shared/ids';
import { buildDefaultAgentSlots } from '../../src/renderer/components/center/orchestrationPromptBuilders';
import {
  abortDagRunBeforeDeleteAndPurge,
  abortSwarmRunBeforeDeleteAndPurge,
  type DeleteAbortCleanupClient,
} from '../../src/renderer/components/center/planExecutionCleanup';
import { ThreadSubmissionRegistry } from '../../src/renderer/components/center/threadSubmissionRegistry';
import type { SwarmRunView } from '../../src/renderer/components/types/uiModels';

function makeSwarmRunView(
  workspaceId: WorkspaceId,
  swarmRunId: SwarmRunId,
  state: SwarmRunView['state'],
): SwarmRunView {
  return {
    swarmRunId,
    workspaceId,
    title: 'Round 13 test run',
    state,
    requiredVerifierQuorum: 1,
    totalTurnsUsed: 1,
    maxTotalTurns: 8,
    committedSeenWatermark: 0,
    members: [],
    messages: [],
    verdicts: [],
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    settlementId: null,
    settledFileCount: null,
    outboxSequence: null,
  };
}

describe('Round 13 active-run delete abort ordering and scoped verification', () => {

  it('aborts matching local controller and awaits backend abortSwarmRun BEFORE purging snapshots on active delete', async () => {
    const wsId = parseWorkspaceId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    const activeRunId = parseSwarmRunId('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    const settledRunId = parseSwarmRunId('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
    const callOrder: string[] = [];

    let resolveAbort: (() => void) | undefined;
    const abortSwarmRun = vi.fn(
      (): Promise<unknown> =>
        new Promise((resolve) => {
          callOrder.push('abort:start');
          resolveAbort = () => {
            callOrder.push('abort:end');
            resolve({ aborted: true });
          };
        }),
    );
    const purgeExecutionSnapshots = vi.fn(() => {
      callOrder.push('purge');
      return Promise.resolve({ purgedCount: 1 });
    });

    const mockClient: DeleteAbortCleanupClient = {
      abortSwarmRun,
      purgeExecutionSnapshots,
    };

    const submissionRegistry = new ThreadSubmissionRegistry();
    const controller = submissionRegistry.begin({
      threadId: `exec-${activeRunId}`,
      mode: 'swarm',
      swarmRunId: activeRunId,
    });
    const concurrentOtherController = submissionRegistry.begin({
      threadId: 'thread-concurrent-chat',
      mode: 'chat',
    });
    expect(controller).not.toBeNull();
    expect(concurrentOtherController).not.toBeNull();

    const activeView = makeSwarmRunView(wsId, activeRunId, 'ACTIVE');
    const settledView = makeSwarmRunView(wsId, settledRunId, 'SETTLED');

    const deletePromise = abortSwarmRunBeforeDeleteAndPurge({
      client: mockClient,
      workspaceId: wsId,
      gatewayOnline: true,
      swarmRunId: activeRunId,
      threadId: `exec-${activeRunId}`,
      swarmHistory: [activeView, settledView],
      swarmRun: activeView,
      submissionRegistry,
    });

    // Local AbortController must be aborted synchronously and purge must NOT fire yet.
    expect(controller?.signal.aborted).toBe(true);
    expect(submissionRegistry.isThreadSubmitting(`exec-${activeRunId}`)).toBe(false);
    expect(concurrentOtherController?.signal.aborted).toBe(false);
    expect(submissionRegistry.isThreadSubmitting('thread-concurrent-chat')).toBe(true);
    expect(abortSwarmRun).toHaveBeenCalledWith(wsId, activeRunId);
    expect(purgeExecutionSnapshots).not.toHaveBeenCalled();

    resolveAbort?.();
    await deletePromise;

    expect(callOrder).toEqual(['abort:start', 'abort:end', 'purge']);

    // Deleting an unrelated already-SETTLED run must NOT abort an unrelated active controller
    // and must NOT call backend abortSwarmRun, while still purging snapshots.
    const otherRegistry = new ThreadSubmissionRegistry();
    const otherController = otherRegistry.begin({
      threadId: `exec-${activeRunId}`,
      mode: 'swarm',
      swarmRunId: activeRunId,
    });
    expect(otherController).not.toBeNull();

    abortSwarmRun.mockClear();
    purgeExecutionSnapshots.mockClear();

    await abortSwarmRunBeforeDeleteAndPurge({
      client: mockClient,
      workspaceId: wsId,
      gatewayOnline: true,
      swarmRunId: settledRunId,
      threadId: `exec-${settledRunId}`,
      swarmHistory: [activeView, settledView],
      swarmRun: activeView,
      submissionRegistry: otherRegistry,
    });

    expect(otherController?.signal.aborted).toBe(false);
    expect(otherRegistry.isThreadSubmitting(`exec-${activeRunId}`)).toBe(true);
    expect(abortSwarmRun).not.toHaveBeenCalled();
    expect(purgeExecutionSnapshots).toHaveBeenCalledTimes(1);
  });

  it('aborts linked hybrid Swarm run and local controller when deleting an active Forge DAG run', async () => {
    const wsId = parseWorkspaceId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    const hybridRunId = parseSwarmRunId('dddddddd-dddd-4ddd-8ddd-dddddddddddd');
    const callOrder: string[] = [];
    const abortSwarmRun = vi.fn(() => {
      callOrder.push('abort');
      return Promise.resolve({ aborted: true });
    });
    const mockClient: DeleteAbortCleanupClient = { abortSwarmRun };

    const submissionRegistry = new ThreadSubmissionRegistry();
    const controller = submissionRegistry.begin({
      threadId: 'thread-dag-1',
      mode: 'dag',
      swarmRunId: hybridRunId,
      goalId: 'goal-123',
    });
    expect(controller).not.toBeNull();

    await abortDagRunBeforeDeleteAndPurge({
      client: mockClient,
      workspaceId: wsId,
      gatewayOnline: true,
      dagRunId: 'dag-goal-123',
      swarmHistory: [makeSwarmRunView(wsId, hybridRunId, 'CONVERGING')],
      swarmRun: null,
      submissionRegistry,
      purgeSnapshots: () => {
        callOrder.push('purge-dag');
      },
    });

    expect(controller?.signal.aborted).toBe(true);
    expect(submissionRegistry.isThreadSubmitting('thread-dag-1')).toBe(false);
    expect(abortSwarmRun).toHaveBeenCalledWith(wsId, hybridRunId);
    expect(callOrder).toEqual(['abort', 'purge-dag']);
  });

  it('embeds scoped minimal verification rules forbidding blind workspace sweeps in default DAG slot objectives', () => {
    const slots = buildDefaultAgentSlots(3, 'claude-opus-4-6', 'high');
    const workerSlot = slots.find((s) => s.role === 'WORKER');
    const verifierSlot = slots.find((s) => s.role === 'VERIFIER');
    expect(workerSlot?.objective).toContain('cargo test --workspace');
    expect(verifierSlot?.objective).toContain('cargo test --workspace');
  });
});
