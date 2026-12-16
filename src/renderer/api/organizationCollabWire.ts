import { NATIVE_ORGANIZATIONS_PATH } from './nativeOrganizationWire';
import type { OrganizationCollabLaunchRequest } from './organizationCollabTypes';

export const ORGANIZATION_COLLAB_MAX_REJECTION_ROUNDS_MIN = 0;
export const ORGANIZATION_COLLAB_MAX_REJECTION_ROUNDS_MAX = 4;
export const ORGANIZATION_COLLAB_DEFAULT_LIST_LIMIT = 20;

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
}

export function buildOrganizationCollabLaunchWireBody(
  request: OrganizationCollabLaunchRequest,
): Record<string, unknown> {
  assertOrganizationCollabLaunchRequest(request);
  const trimmedTitle = request.title?.trim();
  const trimmedWorktree = request.defaultWorktreePath?.trim();
  const teamIds = request.teamIds?.filter((id) => id.trim().length > 0);
  return {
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
  };
}
