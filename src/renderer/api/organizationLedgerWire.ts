import { WireDecodeError } from '../../shared/decode';
import type { WorkspaceId } from '../../shared/ids';
import type {
  OperatorLeadershipScopeRequest,
  OrganizationLeadershipQueryOptions,
  RetireOrganizationTeamRequest,
} from './organizationLedgerTypes';

export function buildOrganizationTeamsPath(workspaceId: WorkspaceId, limit: number): string {
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new RangeError('Team list limit must be a positive safe integer');
  }
  return `/orchestrations/workspaces/${workspaceId}/teams?limit=${String(limit)}`;
}

export function buildOrganizationTeamMembersPath(
  workspaceId: WorkspaceId,
  teamId: string,
  limit: number,
): string {
  if (teamId.trim().length === 0) {
    throw new WireDecodeError('orchestration.teamMembers.teamId', 'expected non-empty teamId');
  }
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new RangeError('Team member list limit must be a positive safe integer');
  }
  return `/orchestrations/workspaces/${workspaceId}/teams/${encodeURIComponent(teamId)}/members?limit=${String(limit)}`;
}

export function buildRetireOrganizationTeamWireBody(
  workspaceId: WorkspaceId,
  teamId: string,
  request: RetireOrganizationTeamRequest,
): RetireOrganizationTeamRequest {
  if (request.scope.workspaceId !== workspaceId) {
    throw new WireDecodeError(
      'orchestration.teamRetire.scope.workspaceId',
      'does not match the requested Workspace path',
    );
  }
  if (request.teamId !== teamId || teamId.trim().length === 0) {
    throw new WireDecodeError(
      'orchestration.teamRetire.teamId',
      'does not match the requested Team path',
    );
  }
  if (!Number.isSafeInteger(request.expectedTeamRevision) || request.expectedTeamRevision < 1) {
    throw new RangeError('expectedTeamRevision must be a positive safe integer');
  }
  return {
    scope: request.scope,
    requestId: request.requestId,
    teamId: request.teamId,
    expectedTeamRevision: request.expectedTeamRevision,
  };
}

export function buildOrganizationLeadershipPath(
  workspaceId: WorkspaceId,
  options: OrganizationLeadershipQueryOptions,
): string {
  if (options.activityId !== undefined && options.teamId !== undefined) {
    throw new RangeError('activityId and teamId cannot both be specified');
  }
  const limit = options.limit ?? 32;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 64) {
    throw new RangeError('Leadership history limit must be between 1 and 64');
  }
  const params = new URLSearchParams();
  if (options.activityId !== undefined) {
    params.set('activityId', options.activityId);
  }
  if (options.teamId !== undefined) {
    params.set('teamId', options.teamId);
  }
  if (options.reviewAfter !== undefined) {
    params.set('reviewAfter', options.reviewAfter);
  }
  params.set('limit', String(limit));
  return `/orchestrations/workspaces/${workspaceId}/leadership?${params.toString()}`;
}

export function buildOperatorLeadershipWireBody(
  workspaceId: WorkspaceId,
  action: 'failover' | 'vacate',
  request: OperatorLeadershipScopeRequest,
): Record<string, unknown> {
  if (
    !Number.isSafeInteger(request.expectedLeadershipRevision) ||
    request.expectedLeadershipRevision < 1
  ) {
    throw new RangeError('expectedLeadershipRevision must be a positive safe integer');
  }
  if (request.activityId != null && request.teamId != null) {
    throw new RangeError('activityId and teamId cannot both be specified');
  }
  if (request.scope != null && request.scope.workspaceId !== workspaceId) {
    throw new WireDecodeError(
      `orchestration.leadership.${action}.scope.workspaceId`,
      'does not match the requested Workspace path',
    );
  }
  return {
    ...(request.scope !== undefined ? { scope: request.scope } : {}),
    ...(request.activityId !== undefined ? { activityId: request.activityId } : {}),
    ...(request.teamId !== undefined ? { teamId: request.teamId } : {}),
    expectedLeadershipRevision: request.expectedLeadershipRevision,
  };
}

export function buildWorkspaceWorkCreditsPath(workspaceId: WorkspaceId, nowMs?: number): string {
  const query = nowMs !== undefined ? `?nowMs=${String(nowMs)}` : '';
  return `/orchestrations/workspaces/${workspaceId}/work-credits/scores${query}`;
}

export function buildTeamWorkCreditsPath(
  workspaceId: WorkspaceId,
  teamId: string,
  nowMs?: number,
): string {
  if (teamId.trim().length === 0) {
    throw new WireDecodeError('orchestration.workCredits.teamId', 'expected non-empty teamId');
  }
  const params = new URLSearchParams({ teamId });
  if (nowMs !== undefined) {
    params.set('nowMs', String(nowMs));
  }
  return `/orchestrations/workspaces/${workspaceId}/work-credits/team-scores?${params.toString()}`;
}
