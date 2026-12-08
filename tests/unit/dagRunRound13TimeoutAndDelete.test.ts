import { describe, expect, it, vi } from 'vitest';
import {
  parseDagRunId,
  parseWorkspaceId,
  type DagRunId,
  type WorkspaceId,
} from '../../src/shared/ids';
import { buildDefaultAgentSlots } from '../../src/renderer/components/center/orchestrationPromptBuilders';
import {
  abortForgeDagBeforeDeleteAndPurge,
  abortOrchestrationDagRunBeforeDeleteAndPurge,
  type DeleteAbortCleanupClient,
} from '../../src/renderer/components/center/planExecutionCleanup';
import { ThreadSubmissionRegistry } from '../../src/renderer/components/center/threadSubmissionRegistry';
import type { DagRunView } from '../../src/renderer/components/types/uiModels';

function makeDagRunView(
  workspaceId: WorkspaceId,
  dagRunId: DagRunId,
  state: DagRunView['state'],
): DagRunView {
  return {
    dagRunId,
    workspaceId,
    title: 'Round 13 test run',
    state,
    requiredVerifierQuorum: 1,
    totalTurnsUsed: 1,
    maxTotalTurns: 8,
    committedSeenWatermark: 0,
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
}

describe('Round 13 active-run delete abort ordering and scoped verification', () => {
  it('aborts matching local controller and awaits backend abortDagRun BEFORE purging snapshots on active delete', async () => {
    const wsId = parseWorkspaceId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    const activeRunId = parseDagRunId('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    const settledRunId = parseDagRunId('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
    const callOrder: string[] = [];

    let resolveAbort: (() => void) | undefined;
    const abortDagRun = vi.fn(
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
      abortDagRun,
      purgeExecutionSnapshots,
    };

    const submissionRegistry = new ThreadSubmissionRegistry();
    const controller = submissionRegistry.begin({
      threadId: `exec-${activeRunId}`,
      mode: 'dag',
      dagRunId: activeRunId,
    });
    const concurrentOtherController = submissionRegistry.begin({
      threadId: 'thread-concurrent-chat',
      mode: 'chat',
    });
    expect(controller).not.toBeNull();
    expect(concurrentOtherController).not.toBeNull();

    const activeView = makeDagRunView(wsId, activeRunId, 'ACTIVE');
    const settledView = makeDagRunView(wsId, settledRunId, 'SETTLED');

    const deletePromise = abortOrchestrationDagRunBeforeDeleteAndPurge({
      client: mockClient,
      workspaceId: wsId,
      gatewayOnline: true,
      dagRunId: activeRunId,
      threadId: `exec-${activeRunId}`,
      dagRunHistory: [activeView, settledView],
      dagRun: activeView,
      submissionRegistry,
    });

    expect(controller?.signal.aborted).toBe(true);
    expect(submissionRegistry.isThreadSubmitting(`exec-${activeRunId}`)).toBe(false);
    expect(concurrentOtherController?.signal.aborted).toBe(false);
    expect(submissionRegistry.isThreadSubmitting('thread-concurrent-chat')).toBe(true);
    expect(abortDagRun).toHaveBeenCalledWith(wsId, activeRunId);
    expect(purgeExecutionSnapshots).not.toHaveBeenCalled();

    resolveAbort?.();
    await deletePromise;

    expect(callOrder).toEqual(['abort:start', 'abort:end', 'purge']);

    const otherRegistry = new ThreadSubmissionRegistry();
    const otherController = otherRegistry.begin({
      threadId: `exec-${activeRunId}`,
      mode: 'dag',
      dagRunId: activeRunId,
    });
    expect(otherController).not.toBeNull();

    abortDagRun.mockClear();
    purgeExecutionSnapshots.mockClear();

    await abortOrchestrationDagRunBeforeDeleteAndPurge({
      client: mockClient,
      workspaceId: wsId,
      gatewayOnline: true,
      dagRunId: settledRunId,
      threadId: `exec-${settledRunId}`,
      dagRunHistory: [activeView, settledView],
      dagRun: activeView,
      submissionRegistry: otherRegistry,
    });

    expect(otherController?.signal.aborted).toBe(false);
    expect(otherRegistry.isThreadSubmitting(`exec-${activeRunId}`)).toBe(true);
    expect(abortDagRun).not.toHaveBeenCalled();
    expect(purgeExecutionSnapshots).toHaveBeenCalledTimes(1);
  });

  it('aborts linked DAG run and local controller when deleting an active Forge DAG run', async () => {
    const wsId = parseWorkspaceId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    const linkedRunId = parseDagRunId('dddddddd-dddd-4ddd-8ddd-dddddddddddd');
    const callOrder: string[] = [];
    const abortDagRun = vi.fn(() => {
      callOrder.push('abort');
      return Promise.resolve({ aborted: true });
    });
    const mockClient: DeleteAbortCleanupClient = { abortDagRun };

    const submissionRegistry = new ThreadSubmissionRegistry();
    const controller = submissionRegistry.begin({
      threadId: 'thread-dag-1',
      mode: 'dag',
      dagRunId: linkedRunId,
      goalId: 'goal-123',
    });
    expect(controller).not.toBeNull();

    await abortForgeDagBeforeDeleteAndPurge({
      client: mockClient,
      workspaceId: wsId,
      gatewayOnline: true,
      dagRunId: 'dag-goal-123',
      dagRunHistory: [makeDagRunView(wsId, linkedRunId, 'CONVERGING')],
      dagRun: null,
      submissionRegistry,
      purgeSnapshots: () => {
        callOrder.push('purge-dag');
      },
    });

    expect(controller?.signal.aborted).toBe(true);
    expect(submissionRegistry.isThreadSubmitting('thread-dag-1')).toBe(false);
    expect(abortDagRun).toHaveBeenCalledWith(wsId, linkedRunId);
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
