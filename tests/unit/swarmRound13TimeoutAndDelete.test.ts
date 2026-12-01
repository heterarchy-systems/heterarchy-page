import { describe, expect, it, vi } from 'vitest';
import {
  parseActivityId,
  parseSnapshotId,
  parseSwarmRunId,
  parseWorkspaceId,
  type SwarmRunId,
  type WorkspaceId,
} from '../../src/shared/ids';
import { planAutonomousRecruitment } from '../../src/renderer/api/autonomousSwarmRecruit';
import {
  DEFAULT_SWARM_TURN_EXECUTION_TIMEOUT_MS,
  buildAutonomousCoordinatorRosterSlot,
  buildStandaloneSwarmTurnDispatchRequest,
} from '../../src/renderer/api/swarmTurnDispatchPayload';
import {
  buildDefaultAgentSlots,
  buildHeterarchyDagHarnessPrompt,
} from '../../src/renderer/components/center/orchestrationPromptBuilders';
import {
  abortDagRunBeforeDeleteAndPurge,
  abortSwarmRunBeforeDeleteAndPurge,
  type ActiveFrontendRunHandle,
  type DeleteAbortCleanupClient,
} from '../../src/renderer/components/center/planExecutionCleanup';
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

describe('Round 13 bounded per-turn timeout, active-run delete abort, and scoped verification', () => {
  it('aligns standalone per-turn executionTimeoutMs to the full 24-hour domain ceiling without premature cutoff', () => {
    const payload = buildStandaloneSwarmTurnDispatchRequest({
      snapshotId: parseSnapshotId('11111111-1111-4111-8111-111111111111'),
      activityId: parseActivityId('22222222-2222-4222-8222-222222222222'),
      defaultWorktreePath: '/tmp/workspace',
      leaseId: 'lease-round13',
      permissions: {
        allowWorkspaceWrite: true,
        allowLocalShell: true,
        allowNetwork: false,
      },
      allowSubagents: false,
    });

    expect(DEFAULT_SWARM_TURN_EXECUTION_TIMEOUT_MS).toBe(86_400_000);
    expect(payload.timeouts.executionTimeoutMs).toBe(86_400_000);
  });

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

    const controller = new AbortController();
    const activeControllerRef: { current: AbortController | null } = { current: controller };
    const activeRunRef: { current: ActiveFrontendRunHandle | null } = {
      current: { threadId: `exec-${activeRunId}`, swarmRunId: activeRunId, goalId: null },
    };
    const onStoppedSubmitting = vi.fn();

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
      activeControllerRef,
      activeRunRef,
      onStoppedSubmitting,
    });

    // Local AbortController must be aborted synchronously and purge must NOT fire yet.
    expect(controller.signal.aborted).toBe(true);
    expect(activeControllerRef.current).toBeNull();
    expect(activeRunRef.current).toBeNull();
    expect(onStoppedSubmitting).toHaveBeenCalledTimes(1);
    expect(abortSwarmRun).toHaveBeenCalledWith(wsId, activeRunId);
    expect(purgeExecutionSnapshots).not.toHaveBeenCalled();

    resolveAbort?.();
    await deletePromise;

    expect(callOrder).toEqual(['abort:start', 'abort:end', 'purge']);

    // Deleting an unrelated already-SETTLED run must NOT abort an unrelated active controller
    // and must NOT call backend abortSwarmRun, while still purging snapshots.
    const otherController = new AbortController();
    const otherControllerRef: { current: AbortController | null } = { current: otherController };
    const otherRunRef: { current: ActiveFrontendRunHandle | null } = {
      current: { threadId: `exec-${activeRunId}`, swarmRunId: activeRunId, goalId: null },
    };
    const otherStop = vi.fn();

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
      activeControllerRef: otherControllerRef,
      activeRunRef: otherRunRef,
      onStoppedSubmitting: otherStop,
    });

    expect(otherController.signal.aborted).toBe(false);
    expect(otherStop).not.toHaveBeenCalled();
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

    const controller = new AbortController();
    const activeControllerRef: { current: AbortController | null } = { current: controller };
    const activeRunRef: { current: ActiveFrontendRunHandle | null } = {
      current: { threadId: 'thread-dag-1', swarmRunId: hybridRunId, goalId: 'goal-123' },
    };
    const onStoppedSubmitting = vi.fn();

    await abortDagRunBeforeDeleteAndPurge({
      client: mockClient,
      workspaceId: wsId,
      gatewayOnline: true,
      dagRunId: 'dag-goal-123',
      swarmHistory: [makeSwarmRunView(wsId, hybridRunId, 'CONVERGING')],
      swarmRun: null,
      activeControllerRef,
      activeRunRef,
      onStoppedSubmitting,
      purgeSnapshots: () => {
        callOrder.push('purge-dag');
      },
    });

    expect(controller.signal.aborted).toBe(true);
    expect(onStoppedSubmitting).toHaveBeenCalledTimes(1);
    expect(abortSwarmRun).toHaveBeenCalledWith(wsId, hybridRunId);
    expect(callOrder).toEqual(['abort', 'purge-dag']);
  });

  it('embeds scoped minimal verification rules forbidding blind workspace sweeps in fallback briefs and DAG harness prompts', () => {
    const plan = planAutonomousRecruitment({
      coordinatorResponse: 'Implement fix in gateway module and add unit verification.',
      originalPrompt: 'Fix abort ordering bug in gateway module.',
      maxMembers: 4,
      coordinatorModelId: 'claude-opus-4-6',
      coordinatorProvider: 'agy',
      coordinatorEffect: 'high',
    });

    expect(plan.usedFallback).toBe(true);
    const worker = plan.members.find((m) => m.role === 'worker');
    const verifier = plan.members.find((m) => m.role === 'verifier');
    expect(worker?.brief).toContain('SCOPED VERIFICATION');
    expect(worker?.brief).toContain('cargo test --workspace');
    expect(worker?.brief).toContain('make test');
    expect(verifier?.brief).toContain('SCOPED VERIFICATION');
    expect(verifier?.brief).toContain('cargo test --workspace');

    const coordSlot = buildAutonomousCoordinatorRosterSlot({
      provider: 'agy',
      modelId: 'claude-opus-4-6',
      effect: 'high',
      agentSlots: undefined,
    });
    expect(coordSlot.objective).toContain('scoped minimal verification');
    expect(coordSlot.objective).toContain('cargo test --workspace');

    const slots = buildDefaultAgentSlots(3, 'claude-opus-4-6', 'high');
    const workerSlot = slots.find((s) => s.role === 'WORKER');
    const verifierSlot = slots.find((s) => s.role === 'VERIFIER');
    expect(workerSlot?.objective).toContain('cargo test --workspace');
    expect(verifierSlot?.objective).toContain('cargo test --workspace');

    const dagPrompt = buildHeterarchyDagHarnessPrompt({
      goalPrompt: 'Fix scheduler deadlock',
      slots,
    });
    expect(dagPrompt).toContain('SCOPED MINIMAL VERIFICATION');
    expect(dagPrompt).toContain('make test');
    expect(dagPrompt).toContain('cargo test --workspace');
  });
});
