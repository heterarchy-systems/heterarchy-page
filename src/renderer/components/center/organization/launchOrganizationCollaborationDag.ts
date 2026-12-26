import { createRequestId, parseWorkspaceId, type WorkspaceId } from '../../../../shared/ids';
import type { GatewayClient } from '../../../api/gatewayClient';
import type {
  NativeOrganizationLedger,
  NativeOrganizationTeam,
} from '../../../api/nativeOrganizationTypes';
import type {
  OrganizationCollabLaunchRequest,
} from '../../../api/organizationCollabTypes';
import type { ComposerApprovalMode, DagRunExecutionPermissions } from '../../../api/types';
import { isRetiredTeam } from '../organizationLedgerUi';
import type { OrganizationMultiTeamLaunchRequest } from './organizationViewContracts';

export type OrganizationMultiTeamLaunchClient = Pick<
  GatewayClient,
  'launchOrganizationCollaboration'
>;

export interface LaunchOrganizationCollaborationDagParams {
  readonly client: OrganizationMultiTeamLaunchClient;
  readonly workspaceId: string;
  readonly workspaceHostPath?: string | null | undefined;
  readonly approvalMode?: ComposerApprovalMode | undefined;
  readonly ledger: NativeOrganizationLedger;
  readonly request: OrganizationMultiTeamLaunchRequest;
}

export interface OrganizationCollaborationLaunchResult {
  readonly run: { readonly dagRunId: string };
}

function activeStaffedTeams(ledger: NativeOrganizationLedger): readonly NativeOrganizationTeam[] {
  return ledger.teams.filter((entry) => !isRetiredTeam(entry) && entry.members.length > 0);
}

function resolveExplicitTeamIds(
  ledger: NativeOrganizationLedger,
  requestedTeamIds: readonly string[],
): readonly string[] {
  const activeIds = new Set(activeStaffedTeams(ledger).map((entry) => entry.team.teamId));
  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const rawId of requestedTeamIds) {
    const trimmed = rawId.trim();
    if (trimmed.length === 0 || seen.has(trimmed) || !activeIds.has(trimmed)) continue;
    seen.add(trimmed);
    deduped.push(trimmed);
  }
  return deduped;
}

function resolveSelectionMode(
  request: OrganizationMultiTeamLaunchRequest,
): 'CEO_AUTONOMOUS' | 'EXPLICIT_TEAMS' {
  if (request.selectionMode === 'CEO_AUTONOMOUS') return 'CEO_AUTONOMOUS';
  if (request.selectionMode === 'EXPLICIT_TEAMS') return 'EXPLICIT_TEAMS';
  return request.teamIds.length > 0 ? 'EXPLICIT_TEAMS' : 'CEO_AUTONOMOUS';
}

function resolveCandidateIntents(
  request: OrganizationMultiTeamLaunchRequest,
  selectionMode: 'CEO_AUTONOMOUS' | 'EXPLICIT_TEAMS',
  selectedTeamIds: readonly string[],
): NonNullable<OrganizationMultiTeamLaunchRequest['candidateIntents']> {
  const candidateIntents = request.candidateIntents ?? [];
  if (candidateIntents.length === 0) return candidateIntents;
  if (selectionMode !== 'EXPLICIT_TEAMS' || request.ceoFullDelegation === true) {
    throw new Error('Forge candidate intents require explicit teams and CEO delegation disabled');
  }
  const selectedIds = new Set(selectedTeamIds);
  const intentTeamIds = new Set<string>();
  for (const intent of candidateIntents) {
    if (!selectedIds.has(intent.teamId) || intentTeamIds.has(intent.teamId)) {
      throw new Error('Forge candidate intents must name one author in each explicitly selected team');
    }
    intentTeamIds.add(intent.teamId);
  }
  return candidateIntents;
}

/**
 * Direct file edits stay off (source edits need explicit Forge candidate intents); shell and domain MCP
 * writes stay on for workers and helpers when the approval mode or full CEO delegation allows them.
 */
export function resolveOperationalCollabPermissions(
  approvalMode: ComposerApprovalMode | undefined,
  ceoFullDelegation: boolean,
): DagRunExecutionPermissions {
  if (approvalMode === 'ask_for_approval' && !ceoFullDelegation) {
    return { allowWorkspaceWrite: false, allowLocalShell: false, allowNetwork: false };
  }
  const allowNetwork = approvalMode === 'full_access' || ceoFullDelegation;
  return {
    allowWorkspaceWrite: false,
    allowLocalShell: true,
    allowNetwork,
  };
}

function buildCandidateLaunchFields(
  candidateIntents: NonNullable<OrganizationMultiTeamLaunchRequest['candidateIntents']>,
  approvalMode: ComposerApprovalMode | undefined,
  ceoFullDelegation: boolean,
  trimmedWorktree: string,
): Pick<
  OrganizationCollabLaunchRequest,
  'candidateIntents' | 'permissions' | 'mcpServers' | 'defaultWorktreePath'
> {
  if (candidateIntents.length > 0) {
    return {
      candidateIntents,
      permissions: { allowWorkspaceWrite: false, allowLocalShell: false, allowNetwork: false },
      mcpServers: [],
    };
  }
  const permissions = resolveOperationalCollabPermissions(approvalMode, ceoFullDelegation);
  return {
    permissions,
    ...(trimmedWorktree.length > 0 ? { defaultWorktreePath: trimmedWorktree } : {}),
  };
}

/**
 * Builds the 2-tier Organization Collaboration launch payload.
 *
 * `ceoFullDelegation` is strictly fail-closed (`false` unless explicitly switched ON in UI).
 */
export function buildOrganizationCollaborationLaunchRequest(params: {
  readonly workspaceId: WorkspaceId;
  readonly workspaceHostPath?: string | null | undefined;
  readonly approvalMode?: ComposerApprovalMode | undefined;
  readonly ledger: NativeOrganizationLedger;
  readonly request: OrganizationMultiTeamLaunchRequest;
}): OrganizationCollabLaunchRequest {
  const { workspaceId, workspaceHostPath, approvalMode, ledger, request } = params;
  const trimmedPrompt = request.prompt.trim();
  if (trimmedPrompt.length === 0) {
    throw new Error('Collaboration prompt must not be empty');
  }
  const staffed = activeStaffedTeams(ledger);
  if (staffed.length === 0) {
    throw new Error('Organization collaboration requires at least 1 active team with members');
  }
  const selectionMode = resolveSelectionMode(request);
  const explicitTeamIds =
    selectionMode === 'EXPLICIT_TEAMS' ? resolveExplicitTeamIds(ledger, request.teamIds) : [];
  if (selectionMode === 'EXPLICIT_TEAMS' && explicitTeamIds.length === 0) {
    throw new Error('Explicit team collaboration requires at least 1 active team with members');
  }
  const candidateIntents = resolveCandidateIntents(request, selectionMode, explicitTeamIds);
  const trimmedTitle = request.title.trim();
  const trimmedWorktree = workspaceHostPath?.trim() ?? '';
  const ceoFullDelegation = request.ceoFullDelegation === true;
  const candidateLaunchFields = buildCandidateLaunchFields(
    candidateIntents,
    approvalMode,
    ceoFullDelegation,
    trimmedWorktree,
  );
  return {
    requestId: createRequestId(),
    workspaceId,
    prompt: trimmedPrompt,
    ceoFullDelegation,
    ...(trimmedTitle.length > 0 ? { title: trimmedTitle } : {}),
    ...(explicitTeamIds.length > 0 ? { teamIds: explicitTeamIds } : {}),
    ...(request.maxPeerRejectionRounds !== undefined
      ? { maxPeerRejectionRounds: request.maxPeerRejectionRounds }
      : {}),
    ...candidateLaunchFields,
  };
}

/**
 * Dispatches a 2-tier Organization collaboration session through Gateway
 * (`/orchestrations/organizations/{organizationId}/collaborations/launch`).
 */
export async function launchOrganizationCollaborationDag(
  params: LaunchOrganizationCollaborationDagParams,
): Promise<OrganizationCollaborationLaunchResult> {
  const workspaceId = parseWorkspaceId(params.workspaceId);
  const organizationId =
    params.request.organizationId.trim().length > 0
      ? params.request.organizationId
      : params.ledger.organization.organizationId;
  const payload = buildOrganizationCollaborationLaunchRequest({
    workspaceId,
    workspaceHostPath: params.workspaceHostPath,
    approvalMode: params.approvalMode,
    ledger: params.ledger,
    request: params.request,
  });
  const collabInspection = await params.client.launchOrganizationCollaboration(
    organizationId,
    payload,
  );
  return {
    run: { dagRunId: collabInspection.session.collabSessionId },
  };
}
