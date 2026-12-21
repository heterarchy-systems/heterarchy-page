import type { GatewayClient } from '../../../api/gatewayClient';
import type {
  ForgeWorkspaceScope,
  ForgeWriterLeaseFoundResult,
  ForgeWriterLeaseGetResult,
} from '../../../api/types';

export type OrganizationCollabCandidateIntentClient = Pick<
  GatewayClient,
  'listWorkspaceScopes' | 'listForgeActivities' | 'listForgeGoals' | 'readCurrentDag' | 'readForgeWriterLease'
>;

export function isOrganizationCollabCandidateIntentClient(
  client: Partial<OrganizationCollabCandidateIntentClient>,
): client is OrganizationCollabCandidateIntentClient {
  return (
    typeof client.listWorkspaceScopes === 'function' &&
    typeof client.listForgeActivities === 'function' &&
    typeof client.listForgeGoals === 'function' &&
    typeof client.readCurrentDag === 'function' &&
    typeof client.readForgeWriterLease === 'function'
  );
}

function scopeMatches(a: ForgeWorkspaceScope, b: ForgeWorkspaceScope): boolean {
  return (
    a.workspace_id === b.workspace_id &&
    a.workspace_revision === b.workspace_revision &&
    a.locator.location_id === b.locator.location_id &&
    a.locator.expected_revision === b.locator.expected_revision &&
    a.locator.relative_root === b.locator.relative_root
  );
}

export function isCandidateWriterLeaseReadback(
  result: ForgeWriterLeaseGetResult,
  expected: {
    readonly scope: ForgeWorkspaceScope;
    readonly activityId: string;
    readonly writerLeaseId: string;
    readonly revision: number;
  },
): result is ForgeWriterLeaseFoundResult {
  if (!result.found) return false;
  return (
    result.state === 'active' &&
    result.status === 'active' &&
    result.revision === expected.revision &&
    result.writer_lease_id === expected.writerLeaseId &&
    result.workspace_id === expected.scope.workspace_id &&
    result.activity_id === expected.activityId &&
    scopeMatches(result.scope, expected.scope)
  );
}
