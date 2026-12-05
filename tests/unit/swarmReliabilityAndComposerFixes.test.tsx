import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  parseAssignmentId,
  parseDagRevision,
  parseGoalId,
  parseLocationId,
  parseLocationRevision,
  parseNodeId,
  parseProfileId,
  parseSnapshotId,
  parseSwarmBoardSeq,
  parseSwarmMemberId,
  parseSwarmRevision,
  parseSwarmRunId,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../src/shared/ids';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { canResumeSwarmRun, resumeComposerSwarmRun } from '../../src/renderer/api/resumeComposerSwarm';
import type { ComposerAgentSlotSpec } from '../../src/renderer/api/runComposerSwarm';
import type { ForgeWorkspaceScope, SwarmMember, SwarmRun } from '../../src/renderer/api/types';
import { FloatingComposer } from '../../src/renderer/components/center/FloatingComposer';
import {
  bindWorkingSwarmMemberStreams,
  executeSwarmRunPause,
} from '../../src/renderer/components/center/executionRunControl';
import { buildDefaultAgentSlots } from '../../src/renderer/components/center/orchestrationPromptBuilders';
import { ThreadSubmissionRegistry } from '../../src/renderer/components/center/threadSubmissionRegistry';
import type { SwarmMemberView, SwarmRunView } from '../../src/renderer/components/types/uiModels';

afterEach(() => {
  cleanup();
});

const WS_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const LOC_ID = parseLocationId('11111111-1111-4111-8111-111111111112');
const RUN_ID = parseSwarmRunId('22222222-2222-4222-8222-222222222222');
const WORKER_ID = parseSwarmMemberId('cccccccc-cccc-4ccc-8ccc-ccccccccccc2');
const SNAP_1 = parseSnapshotId('dddddddd-dddd-4ddd-8ddd-ddddddddddd1');

const SCOPE: ForgeWorkspaceScope = {
  workspace_id: WS_ID,
  workspace_revision: parseWorkspaceRevision(1),
  locator: {
    location_id: LOC_ID,
    expected_revision: parseLocationRevision(1),
    relative_root: '/tmp/heterarchy-resume-test',
  },
};

function makeSwarmView(overrides: Partial<SwarmRunView> = {}): SwarmRunView {
  const defaultMember: SwarmMemberView = {
    memberId: WORKER_ID,
    rosterName: 'worker-1',
    roleKind: 'WORKER',
    profileId: parseProfileId('01a21b15-1103-7fd3-938c-95743e7ad662'),
    modelLabel: 'gpt-6.1-sol',
    memberState: 'WAITING',
    workspaceMode: 'SHARE',
    worktreePath: null,
    committedSeenSeq: 5,
    inflightTargetSeq: 5,
    activeSnapshotId: null,
    latestSnapshotId: null,
    turnsUsed: 1,
  };
  return {
    swarmRunId: RUN_ID,
    workspaceId: WS_ID,
    title: 'Paused run',
    state: 'ACTIVE',
    requiredVerifierQuorum: 1,
    totalTurnsUsed: 4,
    maxTotalTurns: 20,
    maxMembers: 3,
    timestampMs: 1,
    committedSeenWatermark: 10,
    verdicts: [],
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    settlementId: null,
    settledFileCount: null,
    outboxSequence: null,
    members: [defaultMember],
    messages: [],
    ...overrides,
  };
}

function makeWireRun(state: SwarmRun['state'] = 'ACTIVE'): SwarmRun {
  return {
    swarmRunId: RUN_ID,
    workspaceId: WS_ID,
    title: 'Resumed Swarm',
    mode: { kind: 'STANDALONE', hybridTarget: null },
    state,
    maxMembers: 3,
    maxSpawnDepth: 2,
    maxTotalTurns: 20,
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
    revision: parseSwarmRevision(2),
    createdAtMs: 1_000,
    updatedAtMs: 2_000,
    replayed: false,
  };
}

function makeWireWorker(
  memberState: SwarmMember['memberState'],
  turnsUsed: number,
  activeSnapshotId: SwarmMember['activeSnapshotId'],
  latestSnapshotId: SwarmMember['latestSnapshotId'],
): SwarmMember {
  return {
    memberId: WORKER_ID,
    swarmRunId: RUN_ID,
    workspaceId: WS_ID,
    rosterName: 'worker-1',
    roleKind: 'WORKER',
    parentMemberId: null,
    spawnDepth: 1,
    workspaceMode: 'SHARE',
    worktreePath: '/tmp/heterarchy-resume-test',
    memberState,
    identity: {
      profileId: parseProfileId('01a21b15-1103-7fd3-938c-95743e7ad662'),
      participantId: '11111111-1111-4111-8111-111111111119',
      principal: { kind: 'direct_token', id: '11111111-1111-4111-8111-111111111119' },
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

function ControlledSwarmComposerHarness({
  onSubmit,
  onSlotsChange,
}: {
  readonly onSubmit: (submittedText: string, slots: readonly ComposerAgentSlotSpec[]) => void;
  readonly onSlotsChange?: ((slots: readonly ComposerAgentSlotSpec[]) => void) | undefined;
}): ReactElement {
  const [text, setText] = useState('');
  const [slots, setSlots] = useState<readonly ComposerAgentSlotSpec[]>(() =>
    buildDefaultAgentSlots(7, 'gemini-4-neon', 'extra', []),
  );

  return (
    <FloatingComposer
      draftText={text}
      activeWorkspaceName="herterarchy"
      branchName="main"
      worktreeIsolated={false}
      approvalMode="full_access"
      executionMode="swarm"
      dagAgentCount={3}
      swarmAgentCount={7}
      agentSlots={slots}
      onChangeAgentSlots={(next) => {
        setSlots(next);
        onSlotsChange?.(next);
      }}
      equippedSkillIds={[]}
      skills={[]}
      profiles={[]}
      selectedProfileId={null}
      isSubmitting={false}
      mutationsLocked={false}
      onChangeDraftText={setText}
      onToggleWorktree={() => undefined}
      onCycleApprovalMode={() => undefined}
      onSelectProfile={() => undefined}
      onAttachSkill={() => undefined}
      onRemoveSkill={() => undefined}
      onRunSlashAction={() => undefined}
      onSubmitPrompt={() => {
        onSubmit(text, slots);
        return Promise.resolve();
      }}
    />
  );
}

describe('Swarm composer subagent toggle, pause/resume driver controls, and canResumeSwarmRun', () => {
  it('renders Coordinator subagent toggle and multi-line mission textarea in Swarm mode', () => {
    const submitted: { text: string; slots: readonly ComposerAgentSlotSpec[] }[] = [];
    let latestSlots: readonly ComposerAgentSlotSpec[] = [];

    render(
      <ControlledSwarmComposerHarness
        onSubmit={(text, slots) => {
          submitted.push({ text, slots });
        }}
        onSlotsChange={(slots) => {
          latestSlots = slots;
        }}
      />,
    );

    const subagentToggle = screen.getByTestId('swarm-coordinator-subagents-toggle');
    expect(subagentToggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(subagentToggle);
    expect(subagentToggle).toHaveAttribute('aria-pressed', 'true');
    expect(latestSlots[0]?.allowSubagents).toBe(true);

    const textarea = screen.getByTestId('prompt-composer-textarea');
    expect(textarea.tagName).toBe('TEXTAREA');

    const multiLineMission = '## 필수 조직 구성\n1. worker-1: Rust\n2. worker-2: Gateway';
    fireEvent.change(textarea, { target: { value: multiLineMission } });
    expect(textarea).toHaveValue(multiLineMission);

    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true });
    expect(submitted).toHaveLength(0);

    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });
    expect(submitted).toHaveLength(1);
    expect(submitted[0]?.text).toBe(multiLineMission);
  });

  it('evaluates canResumeSwarmRun across backend driverStatus (PAUSED / IDLE / RUNNING) and resumes via POST .../resume', async () => {
    expect(
      canResumeSwarmRun({
        swarm: makeSwarmView({ driverStatus: 'PAUSED' }),
        isPaused: false,
        isLocallyDriving: false,
      }),
    ).toBe(true);

    expect(
      canResumeSwarmRun({
        swarm: makeSwarmView({ driverStatus: 'IDLE' }),
        isPaused: false,
        isLocallyDriving: false,
      }),
    ).toBe(true);

    expect(
      canResumeSwarmRun({
        swarm: makeSwarmView({ driverStatus: 'IDLE' }),
        isPaused: false,
        isLocallyDriving: true,
      }),
    ).toBe(false);

    expect(
      canResumeSwarmRun({
        swarm: makeSwarmView({ driverStatus: 'RUNNING' }),
        isPaused: false,
        isLocallyDriving: false,
      }),
    ).toBe(false);

    expect(
      canResumeSwarmRun({
        swarm: makeSwarmView({ state: 'SETTLED', driverStatus: 'IDLE' }),
        isPaused: false,
        isLocallyDriving: false,
      }),
    ).toBe(false);

    const calls: string[] = [];
    const client = new GatewayClient({
      baseUrl: 'http://127.0.0.1:7979',
      fetchImpl: (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const path = new URL(url).pathname;
        calls.push(`${(init?.method ?? 'GET').toUpperCase()} ${path}`);
        if (path.endsWith('/resume')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                run: makeWireRun('ACTIVE'),
                members: [makeWireWorker('WORKING', 1, SNAP_1, null)],
                driverStatus: 'RUNNING',
              }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            ),
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              run: makeWireRun('SETTLED'),
              channels: [],
              members: [makeWireWorker('WAITING', 2, null, SNAP_1)],
              subscriptions: [],
              pendingDoorbells: [],
              verificationPanel: null,
              verdicts: [],
              driverStatus: 'IDLE',
              terminalDisposition: 'DELIVERED',
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      },
    });

    const snapshots: string[] = [];
    const outcomes: string[] = [];
    const dispositions: string[] = [];
    await resumeComposerSwarmRun({
      client,
      scope: SCOPE,
      swarmRunId: RUN_ID,
      approvalMode: 'approve_for_me',
      workspaceHostPath: '/tmp/heterarchy-resume-test',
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

    expect(calls).toEqual([
      `POST /orchestrations/workspaces/${WS_ID}/swarms/${RUN_ID}/resume`,
      `GET /orchestrations/workspaces/${WS_ID}/swarms/${RUN_ID}`,
    ]);
    expect(snapshots).toEqual([SNAP_1]);
    expect(outcomes).toEqual(['DONE']);
    expect(dispositions).toEqual(['DELIVERED']);
  });

  it('executeSwarmRunPause detaches local controller and calls pauseSwarmRun without calling abortSwarmRun', async () => {
    const registry = new ThreadSubmissionRegistry();
    const controller = registry.begin({ threadId: `exec-${RUN_ID}`, mode: 'swarm', swarmRunId: RUN_ID });
    expect(controller).not.toBeNull();

    const client = new GatewayClient({ baseUrl: 'http://127.0.0.1:7979' });
    const pauseSpy = vi.spyOn(client, 'pauseSwarmRun').mockResolvedValue({
      run: makeWireRun('ACTIVE'),
      members: [makeWireWorker('WAKE_QUEUED', 1, null, null)],
      driverStatus: 'PAUSED',
    });
    const abortSpy = vi.spyOn(client, 'abortSwarmRun');
    const refreshed: string[] = [];
    let pausedIds: readonly string[] = [];

    await executeSwarmRunPause({
      targetSwarmRunId: RUN_ID,
      pauseTarget: { swarmRunId: RUN_ID },
      pauseKey: RUN_ID,
      workspaceId: WS_ID,
      gatewayOnline: true,
      client,
      submissionRegistry: registry,
      setDraftThreads: () => undefined,
      setPausedRunIds: (updater) => {
        pausedIds = updater(pausedIds);
      },
      onRefreshRun: (id) => {
        refreshed.push(id);
      },
      onGateError: () => undefined,
    });

    expect(controller?.signal.aborted).toBe(true);
    expect(pausedIds).toEqual([RUN_ID]);
    expect(pauseSpy).toHaveBeenCalledTimes(1);
    expect(abortSpy).not.toHaveBeenCalled();
    expect(refreshed).toEqual([RUN_ID]);
  });

  it('bindWorkingSwarmMemberStreams auto-binds only WORKING members with activeSnapshotId on ACTIVE runs across SSE refresh or app reopen', () => {
    const bound: string[] = [];
    const activeRun = makeSwarmView({
      state: 'ACTIVE',
      driverStatus: 'RUNNING',
      members: [
        {
          memberId: WORKER_ID,
          rosterName: 'worker-1',
          roleKind: 'WORKER',
          profileId: parseProfileId('01a21b15-1103-7fd3-938c-95743e7ad662'),
          modelLabel: 'gpt-6.1-sol',
          memberState: 'WORKING',
          workspaceMode: 'SHARE',
          worktreePath: null,
          committedSeenSeq: 2,
          inflightTargetSeq: 3,
          activeSnapshotId: SNAP_1,
          latestSnapshotId: SNAP_1,
          snapshotFilter: {
            goalId: parseGoalId(RUN_ID),
            dagRevision: parseDagRevision(1),
            nodeId: parseNodeId(RUN_ID),
            assignmentId: parseAssignmentId(WORKER_ID),
            attempt: 1,
          },
          turnsUsed: 0,
        },
      ],
    });
    const settledRun = makeSwarmView({ state: 'SETTLED', members: activeRun.members });
    bindWorkingSwarmMemberStreams([activeRun, settledRun], (member) => {
      bound.push(`${member.memberId}:${member.activeSnapshotId ?? 'none'}`);
    });
    expect(bound).toEqual([`${WORKER_ID}:${SNAP_1}`]);
  });
});
