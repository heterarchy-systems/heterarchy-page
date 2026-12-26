import {
  parseDagRunEventSeq,
  parseDagRunId,
  parseDagRunMemberId,
  parseDagRunRevision,
  parseProfileId,
  parseRequestId,
  parseWorkspaceId,
  type DagRunId,
  type DagRunMemberId,
  type WorkspaceId,
} from '../../src/shared/ids';
import type {
  DagRun,
  DagRunMember,
} from '../../src/renderer/api/types';

export const FIXTURE_WORKSPACE_ID: WorkspaceId = parseWorkspaceId('11111111-1111-4111-8111-111111111111');
export const FIXTURE_DAG_RUN_ID: DagRunId = parseDagRunId('22222222-2222-4222-8222-222222222222');
export const FIXTURE_MEMBER_ID: DagRunMemberId = parseDagRunMemberId('33333333-3333-4333-8333-333333333333');
export const FIXTURE_PROFILE_ID = parseProfileId('99999999-9999-4999-8999-999999999999');
export const FIXTURE_REQUEST_ID = parseRequestId('ffffffff-ffff-4fff-8fff-ffffffffffff');

export function createDagRunFixture(overrides: Partial<DagRun> = {}): DagRun {
  return {
    dagRunId: FIXTURE_DAG_RUN_ID,
    workspaceId: FIXTURE_WORKSPACE_ID,
    title: 'Fixture DAG run',
    state: 'ACTIVE',
    maxMembers: 6,
    maxSpawnDepth: 1,
    maxTotalTurns: 12,
    totalTurnsUsed: 0,
    requiredVerifierQuorum: 1,
    baselineCommitOid: 'a'.repeat(40),
    baselineTreeBlake3Hex: 'b'.repeat(64),
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    convergedDiffDigestHex: null,
    settlementRequestId: null,
    revision: parseDagRunRevision(1),
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
    replayed: false,
    ...overrides,
  };
}

export function createDagRunMemberFixture(overrides: Partial<DagRunMember> = {}): DagRunMember {
  return {
    memberId: FIXTURE_MEMBER_ID,
    dagRunId: FIXTURE_DAG_RUN_ID,
    workspaceId: FIXTURE_WORKSPACE_ID,
    rosterName: 'coordinator-1',
    roleKind: 'COORDINATOR',
    parentMemberId: null,
    spawnDepth: 0,
    workspaceMode: 'INHERIT',
    worktreePath: null,
    memberState: 'WAITING',
    identity: {
      profileId: FIXTURE_PROFILE_ID,
      participantId: FIXTURE_MEMBER_ID,
      principal: { kind: 'trusted_stdio', id: '' },
    },
    committedSeenSeq: parseDagRunEventSeq(0),
    inflightTargetSeq: parseDagRunEventSeq(0),
    activeSnapshotId: null,
    attemptEpoch: 1,
    turnsUsed: 0,
    lastOutputCommitOid: null,
    lastOutputTreeBlake3Hex: null,
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
    ...overrides,
  };
}
