import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  parseAssignmentId,
  parseDagRevision,
  parseDagRunEventSeq,
  parseDagRunId,
  parseDagRunMemberId,
  parseDagRunRevision,
  parseGoalId,
  parseLocationId,
  parseLocationRevision,
  parseNodeId,
  parseProfileId,
  parseSnapshotId,
  parseWorkspaceId,
  parseWorkspaceRevision,
} from '../../src/shared/ids';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { canResumeDagRun, resumeComposerDagRun } from '../../src/renderer/api/resumeComposerDag';
import type { ComposerAgentSlotSpec } from '../../src/renderer/api/runComposerDag';
import type { DagRun, DagRunMember, ForgeWorkspaceScope } from '../../src/renderer/api/types';
import { FloatingComposer } from '../../src/renderer/components/center/FloatingComposer';
import {
  bindWorkingDagRunMemberStreams,
  executeDagRunPause,
} from '../../src/renderer/components/center/executionRunControl';
import { buildAutoAgentSlots } from '../../src/renderer/components/center/orchestrationPromptBuilders';
import { ThreadSubmissionRegistry } from '../../src/renderer/components/center/threadSubmissionRegistry';
import type { DagRunMemberView, DagRunView } from '../../src/renderer/components/types/uiModels';

afterEach(() => {
  cleanup();
});

const WS_ID = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
const LOC_ID = parseLocationId('11111111-1111-4111-8111-111111111112');
const RUN_ID = parseDagRunId('22222222-2222-4222-8222-222222222222');
const WORKER_ID = parseDagRunMemberId('cccccccc-cccc-4ccc-8ccc-ccccccccccc2');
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

function makeDagRunView(overrides: Partial<DagRunView> = {}): DagRunView {
  const defaultMember: DagRunMemberView = {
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
    dagRunId: RUN_ID,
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
    events: [],
    ...overrides,
  };
}

function makeWireRun(state: DagRun['state'] = 'ACTIVE'): DagRun {
  return {
    dagRunId: RUN_ID,
    workspaceId: WS_ID,
    title: 'Resumed DAG Run',
    state,
    maxMembers: 3,
    maxSpawnDepth: 2,
    maxTotalTurns: 20,
    totalTurnsUsed: 2,
    requiredVerifierQuorum: 1,
    baselineCommitOid: 'a'.repeat(40),
    baselineTreeBlake3Hex: 'b'.repeat(64),
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    settlementRequestId: null,
    revision: parseDagRunRevision(2),
    createdAtMs: 1_000,
    updatedAtMs: 2_000,
    replayed: false,
  };
}

function makeWireWorker(
  memberState: DagRunMember['memberState'],
  turnsUsed: number,
  activeSnapshotId: DagRunMember['activeSnapshotId'],
  latestSnapshotId: DagRunMember['latestSnapshotId'],
): DagRunMember {
  return {
    memberId: WORKER_ID,
    dagRunId: RUN_ID,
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
    committedSeenSeq: parseDagRunEventSeq(turnsUsed),
    inflightTargetSeq: parseDagRunEventSeq(turnsUsed),
    activeSnapshotId,
    latestSnapshotId,
    latestSnapshotAttempt: latestSnapshotId !== null ? 1 : null,
    attemptEpoch: 1,
    turnsUsed,
    lastOutputCommitOid: null,
    lastOutputTreeBlake3Hex: null,
    createdAtMs: 1_000,
    updatedAtMs: 2_000,
  };
}

function ControlledDagComposerHarness({
  onSubmit,
  onSlotsChange,
}: {
  readonly onSubmit: (submittedText: string, slots: readonly ComposerAgentSlotSpec[]) => void;
  readonly onSlotsChange?: ((slots: readonly ComposerAgentSlotSpec[]) => void) | undefined;
}): ReactElement {
  const [text, setText] = useState('');
  const [slots, setSlots] = useState<readonly ComposerAgentSlotSpec[]>(() =>
    buildAutoAgentSlots(7, []),
  );

  return (
    <FloatingComposer
      draftText={text}
      activeWorkspaceName="herterarchy"
      branchName="main"
      worktreeIsolated={false}
      approvalMode="full_access"
      executionMode="dag"
      dagAgentCount={7}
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

describe('DAG composer subagent toggle, pause/resume driver controls, and canResumeDagRun', () => {
  it('renders Coordinator subagent toggle and multi-line mission textarea in DAG mode', () => {
    const submitted: { text: string; slots: readonly ComposerAgentSlotSpec[] }[] = [];
    let latestSlots: readonly ComposerAgentSlotSpec[] = [];

    render(
      <ControlledDagComposerHarness
        onSubmit={(text, slots) => {
          submitted.push({ text, slots });
        }}
        onSlotsChange={(slots) => {
          latestSlots = slots;
        }}
      />,
    );

    const subagentToggle = screen.getByTestId('dag-coordinator-subagents-toggle');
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

  it('evaluates canResumeDagRun across backend driverStatus (PAUSED / IDLE / RUNNING) and resumes via POST .../resume', async () => {
    expect(
      canResumeDagRun({
        dagRun: makeDagRunView({ driverStatus: 'PAUSED' }),
        isPaused: false,
        isLocallyDriving: false,
      }),
    ).toBe(true);

    expect(
      canResumeDagRun({
        dagRun: makeDagRunView({ driverStatus: 'IDLE' }),
        isPaused: false,
        isLocallyDriving: false,
      }),
    ).toBe(true);

    expect(
      canResumeDagRun({
        dagRun: makeDagRunView({ driverStatus: 'IDLE' }),
        isPaused: false,
        isLocallyDriving: true,
      }),
    ).toBe(false);

    expect(
      canResumeDagRun({
        dagRun: makeDagRunView({ driverStatus: 'RUNNING' }),
        isPaused: false,
        isLocallyDriving: false,
      }),
    ).toBe(false);

    expect(
      canResumeDagRun({
        dagRun: makeDagRunView({ state: 'SETTLED', driverStatus: 'IDLE' }),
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
              members: [makeWireWorker('WAITING', 2, null, SNAP_1)],
              acceptanceCriteria: [],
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
    await resumeComposerDagRun({
      client,
      scope: SCOPE,
      dagRunId: RUN_ID,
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
      `POST /orchestrations/workspaces/${WS_ID}/dag-runs/${RUN_ID}/resume`,
      `GET /orchestrations/workspaces/${WS_ID}/dag-runs/${RUN_ID}`,
    ]);
    expect(snapshots).toEqual([SNAP_1]);
    expect(outcomes).toEqual(['DONE']);
    expect(dispositions).toEqual(['DELIVERED']);
  });

  it('executeDagRunPause detaches local controller and calls pauseDagRun without calling abortDagRun', async () => {
    const registry = new ThreadSubmissionRegistry();
    const controller = registry.begin({ threadId: `exec-${RUN_ID}`, mode: 'dag', dagRunId: RUN_ID });
    expect(controller).not.toBeNull();

    const client = new GatewayClient({ baseUrl: 'http://127.0.0.1:7979' });
    const pauseSpy = vi.spyOn(client, 'pauseDagRun').mockResolvedValue({
      run: makeWireRun('ACTIVE'),
      members: [makeWireWorker('WAKE_QUEUED', 1, null, null)],
      driverStatus: 'PAUSED',
    });
    const abortSpy = vi.spyOn(client, 'abortDagRun');
    const refreshed: string[] = [];
    let pausedIds: readonly string[] = [];

    await executeDagRunPause({
      targetDagRunId: RUN_ID,
      pauseTarget: { dagRunId: RUN_ID },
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

  it('bindWorkingDagRunMemberStreams auto-binds only WORKING members with activeSnapshotId on ACTIVE runs across SSE refresh or app reopen', () => {
    const bound: string[] = [];
    const activeRun = makeDagRunView({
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
    const settledRun = makeDagRunView({ state: 'SETTLED', members: activeRun.members });
    bindWorkingDagRunMemberStreams([activeRun, settledRun], (member) => {
      bound.push(`${member.memberId}:${member.activeSnapshotId ?? 'none'}`);
    });
    expect(bound).toEqual([`${WORKER_ID}:${SNAP_1}`]);
  });
});
