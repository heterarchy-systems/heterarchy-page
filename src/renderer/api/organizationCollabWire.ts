import { NATIVE_ORGANIZATIONS_PATH } from './nativeOrganizationWire';
import type { OrganizationCollabLaunchRequest } from './organizationCollabTypes';

export const ORGANIZATION_COLLAB_MAX_REJECTION_ROUNDS_MIN = 0;
export const ORGANIZATION_COLLAB_MAX_REJECTION_ROUNDS_MAX = 4;
export const ORGANIZATION_COLLAB_DEFAULT_LIST_LIMIT = 20;
export const ORGANIZATION_COLLAB_MAX_CANDIDATE_REPOSITORIES = 16;
export const ORGANIZATION_COLLAB_MAX_CANDIDATE_INTENTS = 16;
export const ORGANIZATION_COLLAB_MAX_CANDIDATE_ALLOWED_PATHS = 64;
export const ORGANIZATION_COLLAB_MAX_CANDIDATE_ALLOWED_PATH_BYTES = 65_536;
export const ORGANIZATION_COLLAB_MAX_CANDIDATE_UNTRACKED_PATHS = 64;
export const ORGANIZATION_COLLAB_MAX_CANDIDATE_REQUEST_BYTES = 131_072;

export function organizationCollaborationsPath(organizationId: string, limit?: number): string {
  const base = `${NATIVE_ORGANIZATIONS_PATH}/${encodeURIComponent(organizationId)}/collaborations`;
  if (limit === undefined) return base;
  const bounded = Math.max(1, Math.min(100, Math.trunc(limit)));
  return `${base}?limit=${String(bounded)}`;
}

export function organizationCollaborationLaunchPath(organizationId: string): string {
  return `${organizationCollaborationsPath(organizationId)}/launch`;
}

export function organizationCollaborationDetailPath(
  organizationId: string,
  collabSessionId: string,
): string {
  return `${organizationCollaborationsPath(organizationId)}/${encodeURIComponent(collabSessionId)}`;
}

function assertCandidateLaunchAuthority(request: OrganizationCollabLaunchRequest): void {
  if (
    request.teamIds === undefined ||
    request.teamIds.length === 0 ||
    request.ceoFullDelegation === true ||
    request.permissions === undefined ||
    request.permissions.allowWorkspaceWrite ||
    request.permissions.allowLocalShell ||
    request.permissions.allowNetwork ||
    request.defaultWorktreePath !== undefined ||
    request.mcpServers === undefined
  ) {
    throw new RangeError(
      'candidateIntents require explicit teams, false permissions, empty mcpServers and no defaultWorktreePath',
    );
  }
}

function assertCandidateIntentScope(
  intent: NonNullable<OrganizationCollabLaunchRequest['candidateIntents']>[number],
  selectedTeamIds: ReadonlySet<string>,
  assignedTeamIds: Set<string>,
): void {
  if (!selectedTeamIds.has(intent.teamId) || assignedTeamIds.has(intent.teamId)) {
    throw new RangeError('candidateIntents require one author for an explicitly selected team');
  }
  assignedTeamIds.add(intent.teamId);
  const revisions = [
    intent.expectedGoalRevision,
    intent.dagRevision,
    intent.expectedNodeRevision,
    intent.expectedWriterLeaseRevision,
    intent.expectedAgentRevision,
  ];
  if (revisions.some((revision) => !Number.isSafeInteger(revision) || revision < 1)) {
    throw new RangeError('candidateIntents require positive safe-integer revisions');
  }
  const pathBytes = intent.allowedPaths.reduce(
    (bytes, path) => bytes + new TextEncoder().encode(path).byteLength,
    0,
  );
  if (
    intent.allowedPaths.length < 1 ||
    intent.allowedPaths.length > ORGANIZATION_COLLAB_MAX_CANDIDATE_ALLOWED_PATHS ||
    intent.allowedPaths.some((path) => path.trim().length === 0 || path.length > 4096) ||
    pathBytes > ORGANIZATION_COLLAB_MAX_CANDIDATE_ALLOWED_PATH_BYTES ||
    intent.scopedSource.repositories.length < 1 ||
    intent.scopedSource.repositories.length > ORGANIZATION_COLLAB_MAX_CANDIDATE_REPOSITORIES
  ) {
    throw new RangeError('candidateIntents require a bounded explicit Forge source and path scope');
  }
}

function assertCandidateLaunchScope(
  request: OrganizationCollabLaunchRequest,
  candidateIntents: NonNullable<OrganizationCollabLaunchRequest['candidateIntents']>,
): void {
  if (candidateIntents.length > ORGANIZATION_COLLAB_MAX_CANDIDATE_INTENTS) {
    throw new RangeError('candidateIntents exceeds the 16-team bound');
  }
  assertCandidateLaunchAuthority(request);
  const selectedTeamIds = new Set(request.teamIds ?? []);
  const assignedTeamIds = new Set<string>();
  for (const intent of candidateIntents) {
    assertCandidateIntentScope(intent, selectedTeamIds, assignedTeamIds);
  }
}

export function assertOrganizationCollabLaunchRequest(request: OrganizationCollabLaunchRequest): void {
  if (request.prompt.trim().length === 0) {
    throw new RangeError('Collaboration prompt must not be blank');
  }
  if (request.maxPeerRejectionRounds !== undefined) {
    const rounds = request.maxPeerRejectionRounds;
    if (
      !Number.isSafeInteger(rounds) ||
      rounds < ORGANIZATION_COLLAB_MAX_REJECTION_ROUNDS_MIN ||
      rounds > ORGANIZATION_COLLAB_MAX_REJECTION_ROUNDS_MAX
    ) {
      throw new RangeError(
        `maxPeerRejectionRounds must be an integer between ${String(ORGANIZATION_COLLAB_MAX_REJECTION_ROUNDS_MIN)} and ${String(ORGANIZATION_COLLAB_MAX_REJECTION_ROUNDS_MAX)}`,
      );
    }
  }
  const candidateIntents = request.candidateIntents;
  if (candidateIntents !== undefined && candidateIntents.length > 0) {
    assertCandidateLaunchScope(request, candidateIntents);
  }
}

export function buildOrganizationCollabLaunchWireBody(
  request: OrganizationCollabLaunchRequest,
): Record<string, unknown> {
  assertOrganizationCollabLaunchRequest(request);
  const trimmedTitle = request.title?.trim();
  const trimmedWorktree = request.defaultWorktreePath?.trim();
  const teamIds = request.teamIds?.filter((id) => id.trim().length > 0);
  const body: Record<string, unknown> = {
    requestId: request.requestId,
    workspaceId: request.workspaceId,
    prompt: request.prompt.trim(),
    // Fail-closed: always send explicit boolean; never infer delegation from prompt text.
    ceoFullDelegation: request.ceoFullDelegation === true,
    ...(trimmedTitle !== undefined && trimmedTitle.length > 0 ? { title: trimmedTitle } : {}),
    ...(teamIds !== undefined && teamIds.length > 0 ? { teamIds } : {}),
    ...(request.maxPeerRejectionRounds !== undefined
      ? { maxPeerRejectionRounds: request.maxPeerRejectionRounds }
      : {}),
    ...(request.permissions !== undefined ? { permissions: request.permissions } : {}),
    ...(trimmedWorktree !== undefined && trimmedWorktree.length > 0
      ? { defaultWorktreePath: trimmedWorktree }
      : {}),
    ...(request.mcpServers !== undefined ? { mcpServers: request.mcpServers } : {}),
    ...(request.candidateIntents !== undefined ? { candidateIntents: request.candidateIntents } : {}),
  };
  if (
    request.candidateIntents !== undefined &&
    request.candidateIntents.length > 0 &&
    new TextEncoder().encode(JSON.stringify(body)).byteLength >
      ORGANIZATION_COLLAB_MAX_CANDIDATE_REQUEST_BYTES
  ) {
    throw new RangeError('candidate launch request exceeds the 128 KiB byte limit');
  }
  return body;
}
