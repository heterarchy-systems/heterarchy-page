import { describe, expect, it } from 'vitest';
import { WireDecodeError } from '../../src/shared/decode';
import {
  formatSseCursor,
  parseActivityId,
  IdentityParseError,
  parseForgeOutboxSequence,
  parseGoalId,
  parseSseCursorString,
  parseDagRunEventSeq,
  parseWorkspaceId,
} from '../../src/shared/ids';
import {
  decodeForgeDagCurrentEnvelope,
  decodeForgeDagProgressResponse,
  decodeHealthzResponse,
  decodeOrchestrationSseFrame,
  decodeOutputStreamFrame,
  decodeDagRunInspection,
  decodeWorkspaceSkillsResponse,
  ForgeEnvelopeFailure,
} from '../../src/renderer/api/decoders';
import {
  pickPreferredObservableMember,
  resolveObservableMemberSnapshotId,
  dagRunSnapshotFilter,
} from '../../src/renderer/api/dagRunSnapshot';
import { mapDagRunMemberFromSqlite } from '../../src/renderer/components/center/dagRunAuthority';
import { projectOrchestrationWaveToDagState } from '../../src/renderer/components/center/waveDagProjection';
import type { DagRunView } from '../../src/renderer/components/types/uiModels';

const WS_ID = '11111111-1111-4111-8111-111111111111';
const GOAL_ID = '22222222-2222-4222-8222-222222222222';
const NODE_ID = '33333333-3333-4333-8333-333333333333';
const RUN_ID = '44444444-4444-4444-8444-444444444444';
const SNAPSHOT_ID = '55555555-5555-4555-8555-555555555555';
const REQ_ID = '66666666-6666-4666-8666-666666666666';
const PANEL_ID = '77777777-7777-4777-8777-777777777777';
const MEMBER_ID = '88888888-8888-4888-8888-888888888888';
const PROFILE_ID = '99999999-9999-4999-8999-999999999999';

describe('Branded IDs and 3-sequence space separation', () => {
  it('rejects nil UUIDs and malformed identifiers at runtime', () => {
    expect(parseWorkspaceId(WS_ID.toUpperCase())).toBe(WS_ID);
    expect(() => parseWorkspaceId('00000000-0000-0000-0000-000000000000')).toThrow(
      IdentityParseError,
    );
    expect(() => parseWorkspaceId('not-a-uuid')).toThrow(IdentityParseError);
    expect(() => parseWorkspaceId(123)).toThrow(IdentityParseError);
  });

  it('parses and formats SSE epoch:sequence, DagRun #seq, and Forge outbox sequences strictly', () => {
    const cursor = parseSseCursorString('3:42');
    expect(cursor.epoch).toBe(3);
    expect(cursor.sequence).toBe(42);
    expect(formatSseCursor(cursor)).toBe('3:42');

    expect(() => parseSseCursorString('0:1')).toThrow(IdentityParseError);
    expect(() => parseSseCursorString('3:0')).toThrow(IdentityParseError);
    expect(() => parseSseCursorString('3')).toThrow(IdentityParseError);

    expect(parseDagRunEventSeq(0)).toBe(0);
    expect(parseDagRunEventSeq(15)).toBe(15);
    expect(() => parseDagRunEventSeq(-1)).toThrow(IdentityParseError);

    expect(parseForgeOutboxSequence(7)).toBe(7);
    expect(() => parseForgeOutboxSequence(1.5)).toThrow(IdentityParseError);
  });
});

describe('Gateway unknown boundary decoders', () => {
  it('decodes healthz strictly', () => {
    const decoded = decodeHealthzResponse({ status: 'alive', request_id: REQ_ID });
    expect(decoded).toEqual({ status: 'alive', requestId: REQ_ID });
    expect(() => decodeHealthzResponse({ status: 'dead', request_id: REQ_ID })).toThrow(
      WireDecodeError,
    );
  });

  it('handles found: false vs found: true Forge DAG results and rejects integer found', () => {
    const missing = decodeForgeDagCurrentEnvelope({
      forge_api: 1,
      request_id: REQ_ID,
      ok: true,
      result: { found: false },
    });
    expect(missing).toEqual({ found: false });

    const found = decodeForgeDagCurrentEnvelope({
      forge_api: 1,
      request_id: REQ_ID,
      ok: true,
      result: {
        found: true,
        goal_id: GOAL_ID,
        revision_id: REQ_ID,
        base_goal_revision: 1,
        dag_revision: 4,
        parent_revision: 3,
        created_at_ms: 1700000000,
        head_revision: 4,
        head_updated_at_ms: 1700000100,
        node_count: 1,
        nodes: [
          {
            node_id: NODE_ID,
            ordinal: 0,
            title: 'Implement bridge',
            objective: 'Wire IPC bridge',
            acceptance: ['All tests pass'],
            lifecycle: 'active',
            lifecycle_reason: null,
            status: 'ready',
            waiting_on: [],
            revision: 2,
            evidence_count: 1,
            created_at_ms: 1700000000,
            updated_at_ms: 1700000100,
          },
        ],
        edges: [],
        lineage: [{ prior_node_id: NODE_ID, successor_node_id: NODE_ID, kind: 'split' }],
      },
    });
    expect(found.found).toBe(true);
    if (found.found) {
      expect(found.dag_revision).toBe(4);
      expect(found.nodes[0]?.status).toBe('ready');
      expect(found.lineage[0]?.kind).toBe('split');
    }

    expect(() =>
      decodeForgeDagCurrentEnvelope({
        forge_api: 1,
        request_id: REQ_ID,
        ok: true,
        result: { found: 1 },
      }),
    ).toThrow(WireDecodeError);
  });

  it('decodes source-bound DAG progress, ignores additive fields, and rejects mismatched identities or counts', () => {
    const activityId = parseActivityId('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    const workspaceId = parseWorkspaceId(WS_ID);
    const goalId = parseGoalId(GOAL_ID);
    const payload = {
      workspaceId: WS_ID,
      activityId,
      goalId,
      goalRevision: 3,
      dagRevision: null,
      revisionId: null,
      sourceState: 'unknown',
      nodes: [],
      counts: { pending: 0, running: 0, stopped: 0, verified: 0, failed: 0, unknown: 0 },
      canonical: { status: 'unknown' },
      futureSourceField: 'ignored by the stable consumer',
    };

    const decoded = decodeForgeDagProgressResponse(payload, {
      workspaceId,
      activityId,
      goalId,
    });
    expect(decoded.sourceState).toBe('unknown');
    expect(decoded.canonical.status).toBe('unknown');
    expect(decoded.nodes).toEqual([]);

    expect(() =>
      decodeForgeDagProgressResponse(
        { ...payload, goalId: NODE_ID },
        { workspaceId, activityId, goalId },
      ),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeForgeDagProgressResponse(
        {
          ...payload,
          counts: { pending: 1, running: 0, stopped: 0, verified: 0, failed: 0, unknown: 0 },
        },
        { workspaceId, activityId, goalId },
      ),
    ).toThrow(WireDecodeError);
  });

  it('throws ForgeEnvelopeFailure when Forge envelope carries ok: false', () => {
    expect(() =>
      decodeForgeDagCurrentEnvelope({
        forge_api: 1,
        request_id: REQ_ID,
        ok: false,
        error: {
          code: 'STALE_REVISION',
          message: 'Revision mismatch',
          category: 'conflict',
          retryable: false,
          recovery_action: 'refetch',
          recovery_hint: 'Reload current DAG',
          readback: null,
        },
      }),
    ).toThrow(ForgeEnvelopeFailure);
  });

  it('decodes DagRunInspection with separate 2-phase member watermarks', () => {
    const inspection = decodeDagRunInspection({
      run: {
        dagRunId: RUN_ID,
        workspaceId: WS_ID,
        title: 'Phase 5 DAG Run',
        state: 'CANDIDATE_READY',
        maxMembers: 6,
        maxSpawnDepth: 2,
        maxTotalTurns: 30,
        totalTurnsUsed: 5,
        requiredVerifierQuorum: 1,
        baselineCommitOid: 'a'.repeat(40),
        baselineTreeBlake3Hex: 'b'.repeat(64),
        convergedCommitOid: 'c'.repeat(40),
        convergedTreeBlake3Hex: 'd'.repeat(64),
        convergedDiffDigestHex: 'e'.repeat(64),
        settlementRequestId: null,
        revision: 3,
        createdAtMs: 1000,
        updatedAtMs: 2000,
        replayed: false,
      },
      members: [
        {
          memberId: MEMBER_ID,
          dagRunId: RUN_ID,
          workspaceId: WS_ID,
          rosterName: 'coordinator',
          roleKind: 'COORDINATOR',
          parentMemberId: null,
          spawnDepth: 0,
          workspaceMode: 'INHERIT',
          worktreePath: null,
          memberState: 'WAITING',
          identity: {
            profileId: PROFILE_ID,
            participantId: MEMBER_ID,
            principal: { kind: 'trusted_stdio', id: '' },
          },
          committedSeenSeq: 12,
          inflightTargetSeq: 14,
          activeSnapshotId: SNAPSHOT_ID,
          attemptEpoch: 1,
          turnsUsed: 2,
          lastOutputCommitOid: null,
          lastOutputTreeBlake3Hex: null,
          createdAtMs: 1000,
          updatedAtMs: 1500,
        },
      ],
      acceptanceCriteria: [],
      verificationPanel: {
        panelId: PANEL_ID,
        dagRunId: RUN_ID,
        workspaceId: WS_ID,
        requiredQuorum: 1,
        autoCreated: false,
        seats: [{ memberId: MEMBER_ID, seatKind: 'AUTHOR', assignedAtMs: 1100 }],
        createdAtMs: 1100,
        replayed: false,
      },
      verdicts: [],
    });

    expect(inspection.run.state).toBe('CANDIDATE_READY');
    expect(inspection.members[0]?.committedSeenSeq).toBe(12);
    expect(inspection.members[0]?.inflightTargetSeq).toBe(14);
    const member = inspection.members[0];
    if (member === undefined) {
      throw new Error('expected a decoded DAG-run member');
    }
    expect(dagRunSnapshotFilter(inspection.run, member)).toEqual({
      goalId: RUN_ID,
      dagRevision: 1,
      nodeId: RUN_ID,
      assignmentId: MEMBER_ID,
      attempt: 1,
    });
    expect(dagRunSnapshotFilter(inspection.run, { ...member, attemptEpoch: 2 })).toEqual({
      goalId: RUN_ID,
      dagRevision: 1,
      nodeId: RUN_ID,
      assignmentId: MEMBER_ID,
      attempt: 2,
    });
  });

  it('decodes the required acceptanceCriteria ledger and rejects unknown statuses or missing fields', () => {
    const wireInspection = {
      run: {
        dagRunId: RUN_ID,
        workspaceId: WS_ID,
        title: 'Criteria Run',
        state: 'ACTIVE',
        maxMembers: 3,
        maxSpawnDepth: 1,
        maxTotalTurns: 9,
        totalTurnsUsed: 0,
        requiredVerifierQuorum: 1,
        baselineCommitOid: 'a'.repeat(40),
        baselineTreeBlake3Hex: 'b'.repeat(64),
        convergedCommitOid: null,
        convergedTreeBlake3Hex: null,
        convergedDiffDigestHex: null,
        settlementRequestId: null,
        revision: 1,
        createdAtMs: 1000,
        updatedAtMs: 1000,
        replayed: false,
      },
      members: [],
      verificationPanel: null,
      verdicts: [],
    };
    const criteria = [
      { id: 'tests-pass', text: 'All unit tests pass', status: 'MET', evidence: '507 passed' },
      { id: 'lint-clean', text: 'Lint is clean', status: 'UNOBSERVED', evidence: null },
    ];

    expect(
      decodeDagRunInspection({ ...wireInspection, acceptanceCriteria: criteria }).acceptanceCriteria,
    ).toEqual(criteria);
    expect(() => decodeDagRunInspection(wireInspection)).toThrow(
      /at dagRun\.inspection\.acceptanceCriteria: missing required field/,
    );
    expect(() =>
      decodeDagRunInspection({
        ...wireInspection,
        acceptanceCriteria: [{ ...criteria[0], status: 'PASSED' }],
      }),
    ).toThrow(/acceptanceCriteria\[0\]\.status: unexpected enum value "PASSED"/);
    expect(() =>
      decodeDagRunInspection({
        ...wireInspection,
        acceptanceCriteria: [{ id: 'tests-pass', text: 'All unit tests pass', status: 'PENDING' }],
      }),
    ).toThrow(/acceptanceCriteria\[0\]\.evidence: missing required field/);
  });

  it('decodes Orchestration SSE state_changed and resync_required frames and validates cursor parity', () => {
    const stateChanged = decodeOrchestrationSseFrame({
      event: 'state_changed',
      id: '2:18',
      retry: null,
      data: JSON.stringify({
        epoch: 2,
        sequence: 18,
        kind: 'dag_run_event_posted',
        resourceId: RUN_ID,
        resourceRevision: 5,
        workspaceId: WS_ID,
        occurredAtMs: 1700000200,
      }),
    });
    expect(stateChanged.type).toBe('state_changed');
    if (stateChanged.type === 'state_changed') {
      expect(stateChanged.event.epoch).toBe(2);
      expect(stateChanged.event.sequence).toBe(18);
    }

    expect(() =>
      decodeOrchestrationSseFrame({
        event: 'state_changed',
        id: '2:19',
        retry: null,
        data: JSON.stringify({
          epoch: 2,
          sequence: 18,
          kind: 'dag_run_changed',
          resourceId: RUN_ID,
          resourceRevision: 5,
          workspaceId: WS_ID,
          occurredAtMs: 1700000200,
        }),
      }),
    ).toThrow(WireDecodeError);

    const resyncLag = decodeOrchestrationSseFrame({
      event: 'resync_required',
      id: null,
      retry: '2000',
      data: JSON.stringify({
        reason: { lag: { missedEvents: 9 } },
        currentEpoch: 3,
        lastDeliveredSequence: 18,
      }),
    });
    expect(resyncLag).toEqual({
      type: 'resync_required',
      retryMs: 2000,
      notice: {
        reason: { lag: { missedEvents: 9 } },
        currentEpoch: 3,
        lastDeliveredSequence: 18,
      },
    });
  });

  it('decodes Phase 2 output-stream SSE frames and workspace-skills responses', () => {
    const prefix = decodeOutputStreamFrame({
      event: 'snapshot_prefix',
      id: null,
      retry: null,
      data: JSON.stringify({
        snapshotId: SNAPSHOT_ID,
        workspaceId: WS_ID,
        offset: 5,
        text: 'hello',
        status: 'SPAWNED',
      }),
    });
    expect(prefix.type).toBe('snapshot_prefix');

    const delta = decodeOutputStreamFrame({
      event: 'delta',
      id: null,
      retry: null,
      data: JSON.stringify({
        snapshotId: SNAPSHOT_ID,
        offset: 11,
        chunk: ' world',
      }),
    });
    expect(delta.type).toBe('delta');

    const completed = decodeOutputStreamFrame({
      event: 'completed',
      id: null,
      retry: null,
      data: JSON.stringify({
        snapshotId: SNAPSHOT_ID,
        totalBytes: 11,
        status: 'EXITED',
        exitCode: 0,
      }),
    });
    expect(completed.type).toBe('completed');

    const skills = decodeWorkspaceSkillsResponse({
      workspaceId: WS_ID,
      skills: [
        {
          name: 'codebase-refactor-guardian',
          description: 'Refactor guardrails',
          scope: 'workspace',
          relativeId: '.agents/skills/codebase-refactor-guardian/SKILL.md',
        },
      ],
      truncated: false,
    });
    expect(skills.workspaceId).toBe(WS_ID);
    expect(skills.truncated).toBe(false);
    expect(skills.skills[0]?.scope).toBe('workspace');
    expect(skills.skills[0]?.relativeId).toBe('.agents/skills/codebase-refactor-guardian/SKILL.md');
  });

  it('preserves latestSnapshotId and latestSnapshotAttempt for KILLED members in ABORTED runs and projects onto DAG nodes', () => {
    const LIVE_SNAPSHOT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const WORKER_MEMBER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const baseMember = {
      memberId: MEMBER_ID,
      dagRunId: RUN_ID,
      workspaceId: WS_ID,
      rosterName: 'coordinator',
      roleKind: 'COORDINATOR',
      parentMemberId: null,
      spawnDepth: 0,
      workspaceMode: 'INHERIT',
      worktreePath: null,
      memberState: 'KILLED',
      identity: {
        profileId: PROFILE_ID,
        participantId: MEMBER_ID,
        principal: { kind: 'trusted_stdio', id: '' },
      },
      committedSeenSeq: 1,
      inflightTargetSeq: 1,
      activeSnapshotId: null,
      latestSnapshotId: SNAPSHOT_ID,
      latestSnapshotAttempt: 1,
      attemptEpoch: 2,
      turnsUsed: 1,
      lastOutputCommitOid: null,
      lastOutputTreeBlake3Hex: null,
      createdAtMs: 1000,
      updatedAtMs: 2000,
    };
    const baseInspection = {
      run: {
        dagRunId: RUN_ID,
        workspaceId: WS_ID,
        title: 'Aborted Wave Run',
        state: 'ABORTED',
        maxMembers: 4,
        maxSpawnDepth: 2,
        maxTotalTurns: 16,
        totalTurnsUsed: 1,
        requiredVerifierQuorum: 1,
        baselineCommitOid: 'a'.repeat(40),
        baselineTreeBlake3Hex: 'b'.repeat(64),
        convergedCommitOid: null,
        convergedTreeBlake3Hex: null,
        convergedDiffDigestHex: null,
        settlementRequestId: null,
        revision: 4,
        createdAtMs: 1000,
        updatedAtMs: 2000,
        replayed: false,
      },
      members: [
        baseMember,
        {
          ...baseMember,
          memberId: WORKER_MEMBER_ID,
          rosterName: 'worker-1',
          roleKind: 'WORKER',
          memberState: 'KILLED',
          activeSnapshotId: null,
          latestSnapshotId: null,
          latestSnapshotAttempt: null,
          attemptEpoch: 1,
          turnsUsed: 0,
        },
      ],
      acceptanceCriteria: [],
      verificationPanel: null,
      verdicts: [],
    };

    const inspection = decodeDagRunInspection(baseInspection);
    const killedMember = inspection.members[0];
    const idleMember = inspection.members[1];
    if (killedMember === undefined || idleMember === undefined) {
      throw new Error('expected two decoded DAG-run members');
    }

    expect(killedMember.activeSnapshotId).toBeNull();
    expect(killedMember.latestSnapshotId).toBe(SNAPSHOT_ID);
    expect(killedMember.latestSnapshotAttempt).toBe(1);
    expect(idleMember.latestSnapshotId).toBeNull();
    expect(idleMember.latestSnapshotAttempt).toBeNull();

    const killedView = mapDagRunMemberFromSqlite(inspection.run, killedMember, []);
    const idleView = mapDagRunMemberFromSqlite(inspection.run, idleMember, []);
    expect(killedView.activeSnapshotId).toBeNull();
    expect(killedView.latestSnapshotId).toBe(SNAPSHOT_ID);
    expect(resolveObservableMemberSnapshotId(killedView)).toBe(SNAPSHOT_ID);
    expect(killedView.snapshotFilter).toEqual({
      goalId: RUN_ID,
      dagRevision: 1,
      nodeId: RUN_ID,
      assignmentId: MEMBER_ID,
      attempt: 1,
    });
    expect(
      dagRunSnapshotFilter(inspection.run, {
        memberId: killedMember.memberId,
        attemptEpoch: 2,
        latestSnapshotAttempt: 1,
      }).attempt,
    ).toBe(1);
    expect(resolveObservableMemberSnapshotId(idleView)).toBeNull();
    expect(idleView.snapshotFilter).toBeUndefined();

    // Active WORKING turn must still use activeSnapshotId and attemptEpoch over prior latestSnapshotAttempt
    const workingMember = decodeDagRunInspection({
      ...baseInspection,
      members: [
        {
          ...baseMember,
          memberId: WORKER_MEMBER_ID,
          rosterName: 'worker-1',
          roleKind: 'WORKER',
          memberState: 'WORKING',
          activeSnapshotId: LIVE_SNAPSHOT_ID,
          attemptEpoch: 2,
        },
      ],
    }).members[0];
    if (workingMember === undefined) {
      throw new Error('expected decoded working member');
    }
    const workingView = mapDagRunMemberFromSqlite(inspection.run, workingMember, []);
    expect(resolveObservableMemberSnapshotId(workingView)).toBe(LIVE_SNAPSHOT_ID);
    expect(workingView.snapshotFilter?.attempt).toBe(2);
    expect(
      pickPreferredObservableMember(
        [killedView, workingView],
        (m) => resolveObservableMemberSnapshotId(m) !== null && m.snapshotFilter !== undefined,
      )?.memberId,
    ).toBe(WORKER_MEMBER_ID);
    expect(
      pickPreferredObservableMember(
        [idleView, killedView],
        (m) => resolveObservableMemberSnapshotId(m) !== null && m.snapshotFilter !== undefined,
      )?.memberId,
    ).toBe(killedView.memberId);

    const abortedDagRunView: DagRunView = {
      dagRunId: RUN_ID,
      workspaceId: WS_ID,
      title: 'Aborted Wave Run',
      state: 'ABORTED',
      requiredVerifierQuorum: 1,
      totalTurnsUsed: 1,
      maxTotalTurns: 16,
      committedSeenWatermark: 1,
      members: [killedView, idleView],
      events: [],
      verdicts: [],
      convergedCommitOid: null,
      convergedTreeBlake3Hex: null,
      convergedDiffDigestHex: null,
      settlementId: null,
      settledFileCount: null,
      outboxSequence: null,
    };

    const projected = projectOrchestrationWaveToDagState({
      dagState: { kind: 'none' },
      activeThreadSummary: {
        id: `dag-run-${RUN_ID}`,
        kind: 'execution',
        workspaceId: WS_ID,
        title: 'Aborted Wave Run',
        relativeAge: '방금',
        unread: false,
        branchName: 'main',
        status: 'partial',
        executionMode: 'dag',
        goalId: null,
        dagRunId: RUN_ID,
        favorite: false,
      },
      activeDraftTurn: null,
      resolvedActiveThread: null,
      dagRun: abortedDagRunView,
      dagRunHistory: [abortedDagRunView],
      activeWorkspaceId: WS_ID,
    });
    expect(projected).not.toBeNull();
    const coordinatorNode = projected?.dagState.nodes.find((n) => n.nodeId === MEMBER_ID);
    expect(coordinatorNode?.snapshotId).toBe(SNAPSHOT_ID);
    expect(projected?.memberByNodeId.get(MEMBER_ID)?.snapshotId).toBe(SNAPSHOT_ID);
    expect(projected?.memberByNodeId.get(MEMBER_ID)?.snapshotFilter?.attempt).toBe(1);

    // Fail-closed decoder checks for malformed latestSnapshotId / latestSnapshotAttempt
    expect(() =>
      decodeDagRunInspection({
        ...baseInspection,
        members: [{ ...baseMember, latestSnapshotAttempt: 0 }],
      }),
    ).toThrow(WireDecodeError);
    expect(() =>
      decodeDagRunInspection({
        ...baseInspection,
        members: [{ ...baseMember, latestSnapshotId: 'not-a-uuid' }],
      }),
    ).toThrow(IdentityParseError);
  });
});
