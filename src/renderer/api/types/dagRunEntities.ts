// Domain API types (dagRunEntities) — split from src/renderer/api/types.ts.


import type { DagRunEventSeq, DagRunId, DagRunMemberId, ProfileId, SnapshotId, WorkspaceId } from '../../../shared/ids';
import type { CliExecutionUsageReceipt } from '../dagConvergenceTypes';
import type { ExecutionPreference } from '../profileTypes';
import type { DagRunMemberState, DagRunPrincipalIdentity, DagRunRoleKind, DagRunWorkspaceMode } from './primitives';

export interface DagRunMember {
  readonly memberId: DagRunMemberId;
  readonly dagRunId: DagRunId;
  readonly workspaceId: WorkspaceId;
  readonly rosterName: string;
  readonly roleKind: DagRunRoleKind;
  readonly parentMemberId: DagRunMemberId | null;
  readonly spawnDepth: number;
  readonly workspaceMode: DagRunWorkspaceMode;
  readonly worktreePath: string | null;
  readonly memberState: DagRunMemberState;
  readonly identity: {
    readonly profileId: ProfileId;
    readonly participantId: string;
    readonly principal: DagRunPrincipalIdentity;
  };
  readonly executionPreference?: ExecutionPreference | null | undefined;
  readonly committedSeenSeq: DagRunEventSeq;
  readonly inflightTargetSeq: DagRunEventSeq;
  readonly queuedWakeSeq?: DagRunEventSeq | undefined;
  readonly activeSnapshotId: SnapshotId | null;
  readonly latestSnapshotId?: SnapshotId | null | undefined;
  readonly latestSnapshotAttempt?: number | null | undefined;
  readonly attemptEpoch: number;
  readonly turnsUsed: number;
  readonly lastOutputCommitOid: string | null;
  readonly lastOutputTreeBlake3Hex: string | null;
  readonly usageReceipt?: CliExecutionUsageReceipt | null | undefined;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}
