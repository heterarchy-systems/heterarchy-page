import type { ActivityId } from '../../shared/ids';
import type { GatewayClient } from './gatewayClient';
import type { ForgeWorkspaceScope } from './types';

type ListedForgeActivity = Awaited<
  ReturnType<GatewayClient['listForgeActivities']>
>['activities'][number];

export interface ResolvedForgeLeaseContext {
  readonly writerLeaseId: string;
  readonly expectedRevision: number;
  readonly forgeSessionId: string;
  readonly activityId: ActivityId;
}

function isLiveLeasedActivity(activity: ListedForgeActivity, nowMs: number): boolean {
  return (
    activity.state === 'open' &&
    activity.liveness === 'live' &&
    activity.lease_owner_id !== null &&
    activity.lease_revision >= 1 &&
    (activity.lease_until_ms === null || activity.lease_until_ms > nowMs)
  );
}

async function probeCandidateLeaseId(params: {
  readonly client: GatewayClient;
  readonly scope: ForgeWorkspaceScope;
  readonly writerLeaseId: string;
  readonly expectedRevision: number;
  readonly signal: AbortSignal;
}): Promise<ResolvedForgeLeaseContext | null> {
  try {
    const lease = await params.client.readForgeWriterLease(
      {
        scope: params.scope,
        writerLeaseId: params.writerLeaseId,
        expectedRevision: params.expectedRevision,
      },
      params.signal,
    );
    if (
      lease.found &&
      lease.status === 'active' &&
      lease.owner_session_id !== null &&
      lease.lease_until_ms > Date.now()
    ) {
      return {
        writerLeaseId: lease.writer_lease_id,
        expectedRevision: lease.revision,
        forgeSessionId: lease.owner_session_id,
        activityId: lease.activity_id,
      };
    }
  } catch {
    // Candidate lease ID was stale or unreadable; caller tries next candidate.
  }
  return null;
}

async function probeActivityWriterLease(
  client: GatewayClient,
  scope: ForgeWorkspaceScope,
  candidate: ListedForgeActivity,
  signal: AbortSignal,
): Promise<ResolvedForgeLeaseContext | null> {
  const candidateLeaseIds =
    candidate.lease_owner_id !== null && candidate.lease_owner_id !== candidate.activity_id
      ? [candidate.lease_owner_id, candidate.activity_id]
      : [candidate.activity_id];
  for (const candidateLeaseId of candidateLeaseIds) {
    const found = await probeCandidateLeaseId({
      client,
      scope,
      writerLeaseId: candidateLeaseId,
      expectedRevision: candidate.lease_revision,
      signal,
    });
    if (found !== null) {
      return found;
    }
  }
  return null;
}

export async function discoverForgeLeaseIfApplicable(
  skipForAutonomousSwarm: boolean,
  client: GatewayClient,
  scope: ForgeWorkspaceScope,
  locator: string,
  signal: AbortSignal,
): Promise<{
  readonly lease: ResolvedForgeLeaseContext | null;
  readonly fallbackActivityId: ActivityId | null;
}> {
  if (skipForAutonomousSwarm) {
    return { lease: null, fallbackActivityId: null };
  }
  try {
    const activityList = await client.listForgeActivities(
      {
        locator,
        workspace_id: scope.workspace_id,
        workspace_revision: scope.workspace_revision,
        limit: 32,
      },
      signal,
    );
    const firstActivityId = activityList.activities.at(0)?.activity_id ?? null;
    const nowMs = Date.now();
    const leasedCandidates = activityList.activities.filter((a) => isLiveLeasedActivity(a, nowMs));
    for (const candidate of leasedCandidates) {
      const found = await probeActivityWriterLease(client, scope, candidate, signal);
      if (found !== null) {
        return { lease: found, fallbackActivityId: found.activityId };
      }
    }
    return { lease: null, fallbackActivityId: firstActivityId };
  } catch {
    return { lease: null, fallbackActivityId: null };
  }
}
