import { parseAssignmentId, parseDagRevision, parseGoalId, parseNodeId } from '../../shared/ids';
import type { ExecutionSnapshotFilterParams, SwarmMember, SwarmRun } from './types';

/** Resolve the snapshot ID whose captured output stream can be observed for a member. */
export function resolveObservableMemberSnapshotId<TSnapshot extends string = string>(
  member:
    | {
        readonly activeSnapshotId: TSnapshot | null;
        readonly latestSnapshotId?: TSnapshot | null | undefined;
      }
    | null
    | undefined,
): TSnapshot | null {
  if (member === null || member === undefined) {
    return null;
  }
  return member.activeSnapshotId ?? member.latestSnapshotId ?? null;
}

/** Resolve the execution attempt matching a member's observable snapshot. */
export function resolveObservableMemberAttempt(member: {
  readonly activeSnapshotId?: string | null | undefined;
  readonly attemptEpoch: number;
  readonly latestSnapshotAttempt?: number | null | undefined;
}): number {
  if (member.activeSnapshotId !== null && member.activeSnapshotId !== undefined) {
    return member.attemptEpoch;
  }
  return member.latestSnapshotAttempt ?? member.attemptEpoch;
}

/** Select the preferred observable member, prioritizing selected and live active turns first. */
export function pickPreferredObservableMember<
  TMember extends {
    readonly memberId: string;
    readonly memberState: string;
    readonly activeSnapshotId: string | null;
    readonly latestSnapshotId?: string | null | undefined;
  },
>(
  members: readonly TMember[],
  isObservable: (member: TMember) => boolean,
  preferredMemberId?: string | null,
): TMember | undefined {
  const observable = members.filter(isObservable);
  if (preferredMemberId !== undefined && preferredMemberId !== null) {
    const selected = observable.find((member) => member.memberId === preferredMemberId);
    if (selected !== undefined) {
      return selected;
    }
  }
  return (
    observable.find(
      (member) =>
        (member.memberState === 'WORKING' || member.memberState === 'WAKE_QUEUED') &&
        member.activeSnapshotId !== null,
    ) ??
    observable.find(
      (member) => member.memberState === 'WORKING' || member.memberState === 'WAKE_QUEUED',
    ) ??
    observable.at(0)
  );
}

/** Reconstruct the exact attempt key sealed by the native Swarm dispatcher. */
export function swarmSnapshotFilter(
  run: Pick<SwarmRun, 'swarmRunId' | 'mode'>,
  member: Pick<SwarmMember, 'memberId' | 'attemptEpoch'> &
    Partial<Pick<SwarmMember, 'activeSnapshotId' | 'latestSnapshotAttempt'>>,
): Omit<ExecutionSnapshotFilterParams, 'fromOffset'> {
  const target = run.mode.hybridTarget;
  return {
    goalId: target?.goalId ?? parseGoalId(run.swarmRunId),
    dagRevision: target?.dagRevision ?? parseDagRevision(1),
    nodeId: target?.nodeId ?? parseNodeId(run.swarmRunId),
    assignmentId: parseAssignmentId(member.memberId),
    attempt: resolveObservableMemberAttempt(member),
  };
}
