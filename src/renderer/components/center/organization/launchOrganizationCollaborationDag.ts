import { createRequestId, parseWorkspaceId, type WorkspaceId } from '../../../../shared/ids';
import type { LaunchDagRunRequest, LaunchDagRunResponse } from '../../../api/dagRunDriverTypes';
import type { GatewayClient } from '../../../api/gatewayClient';
import type {
  NativeOrganizationLedger,
  NativeOrganizationTeam,
} from '../../../api/nativeOrganizationTypes';
import type {
  OrganizationCollabInspection,
  OrganizationCollabLaunchRequest,
} from '../../../api/organizationCollabTypes';
import {
  mapApprovalModeToWire,
  resolveDagRunExecutionPermissions,
} from '../../../api/runComposerDag';
import type { CliEngine, ComposerApprovalMode } from '../../../api/types';
import type { AgentProfileView } from '../../types/uiModels';
import { isRetiredTeam } from '../organizationLedgerUi';
import type { OrganizationMultiTeamLaunchRequest } from './organizationViewContracts';

export type OrganizationMultiTeamLaunchClient = Partial<
  Pick<GatewayClient, 'launchOrganizationCollaboration' | 'launchDagRun'>
> &
  (
    | Pick<GatewayClient, 'launchOrganizationCollaboration'>
    | Pick<GatewayClient, 'launchDagRun'>
  );

export interface LaunchOrganizationCollaborationDagParams {
  readonly client: OrganizationMultiTeamLaunchClient;
  readonly workspaceId: string;
  readonly workspaceHostPath?: string | null | undefined;
  readonly approvalMode?: ComposerApprovalMode | undefined;
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly request: OrganizationMultiTeamLaunchRequest;
  readonly signal?: AbortSignal | undefined;
}

export interface OrganizationCollaborationLaunchResult {
  readonly run: { readonly dagRunId: string };
  readonly collabInspection?: OrganizationCollabInspection | undefined;
  readonly legacyLaunch?: LaunchDagRunResponse | undefined;
}

const DEFAULT_PROVIDER: CliEngine = 'claude';
const DEFAULT_MODEL_ID = 'claude-sonnet-5-5';
const DEFAULT_EFFECT = 'high';
const VALID_EFFECTS = new Set(['low', 'medium', 'high', 'xhigh', 'extra', 'max']);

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

function buildCandidateLaunchFields(
  candidateIntents: NonNullable<OrganizationMultiTeamLaunchRequest['candidateIntents']>,
  permissions: ReturnType<typeof resolveDagRunExecutionPermissions> | undefined,
  trimmedWorktree: string,
): Pick<OrganizationCollabLaunchRequest, 'candidateIntents' | 'permissions' | 'mcpServers' | 'defaultWorktreePath'> {
  if (candidateIntents.length > 0) {
    return {
      candidateIntents,
      permissions: { allowWorkspaceWrite: false, allowLocalShell: false, allowNetwork: false },
      mcpServers: [],
    };
  }
  return {
    ...(permissions !== undefined ? { permissions } : {}),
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
  const permissions =
    approvalMode !== undefined ? resolveDagRunExecutionPermissions(approvalMode) : undefined;
  const candidateLaunchFields = buildCandidateLaunchFields(
    candidateIntents,
    permissions,
    trimmedWorktree,
  );
  return {
    requestId: createRequestId(),
    workspaceId,
    prompt: trimmedPrompt,
    ceoFullDelegation: request.ceoFullDelegation === true,
    ...(trimmedTitle.length > 0 ? { title: trimmedTitle } : {}),
    ...(explicitTeamIds.length > 0 ? { teamIds: explicitTeamIds } : {}),
    ...(request.maxPeerRejectionRounds !== undefined
      ? { maxPeerRejectionRounds: request.maxPeerRejectionRounds }
      : {}),
    ...candidateLaunchFields,
  };
}

function resolveCliEngine(raw: string): CliEngine {
  const lower = raw.trim().toLowerCase();
  if (lower === 'agy' || lower.includes('antigravity') || lower.includes('gemini')) return 'agy';
  if (lower === 'codex' || lower.includes('openai')) return 'codex';
  return DEFAULT_PROVIDER;
}

function firstNonEmptyString(values: readonly (string | null | undefined)[]): string {
  for (const candidate of values) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }
  return '';
}

function resolveLegacyOrchestratorSpec(
  ledger: NativeOrganizationLedger,
  profiles: readonly AgentProfileView[],
): { readonly provider: CliEngine; readonly modelId: string; readonly effect: string } {
  const profile = profiles.find(
    (item) => item.profileId === ledger.organization.orchestrator.profileId,
  );
  if (profile === undefined) {
    return { provider: DEFAULT_PROVIDER, modelId: DEFAULT_MODEL_ID, effect: DEFAULT_EFFECT };
  }
  const pref = profile.executionPreference;
  const rawProvider = firstNonEmptyString([pref?.cliEngine, profile.cliEngine, profile.providerFamily]);
  const rawModel = firstNonEmptyString([pref?.preferredModel, profile.preferredModel]);
  const rawEffect = firstNonEmptyString([pref?.preferredReasoning, profile.preferredReasoning]).toLowerCase();
  return {
    provider: resolveCliEngine(rawProvider),
    modelId: rawModel.length > 0 ? rawModel : DEFAULT_MODEL_ID,
    effect: VALID_EFFECTS.has(rawEffect) ? rawEffect : DEFAULT_EFFECT,
  };
}

function buildLegacyFallbackDagRequest(
  params: LaunchOrganizationCollaborationDagParams,
  collabRequest: OrganizationCollabLaunchRequest,
): LaunchDagRunRequest {
  const spec = resolveLegacyOrchestratorSpec(params.ledger, params.profiles);
  const wireApproval = mapApprovalModeToWire(params.approvalMode);
  const worktree = params.workspaceHostPath?.trim() ?? '';
  return {
    requestId: collabRequest.requestId,
    title: collabRequest.title ?? params.ledger.organization.displayName,
    prompt: collabRequest.prompt,
    executionStyle: 'AUTONOMOUS',
    count: Math.max(1, collabRequest.teamIds?.length ?? activeStaffedTeams(params.ledger).length),
    coordinatorProvider: spec.provider,
    coordinatorModelId: spec.modelId,
    coordinatorEffect: spec.effect,
    ...(wireApproval !== undefined ? { approvalMode: wireApproval } : {}),
    ...(collabRequest.permissions !== undefined ? { permissions: collabRequest.permissions } : {}),
    defaultWorktreePath: worktree.length > 0 ? worktree : '.',
  };
}

/**
 * Dispatches a 2-tier Organization collaboration session through Gateway
 * (`/orchestrations/organizations/{organizationId}/collaborations/launch`),
 * falling back to `launchDagRun` only for legacy test mocks without the 2-tier method.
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

  if (
    (payload.candidateIntents !== undefined && payload.candidateIntents.length > 0) ||
    payload.permissions?.allowWorkspaceWrite === true
  ) {
    if (typeof params.client.launchOrganizationCollaboration !== 'function') {
      throw new Error('Workspace-write launches require the native Organization collaboration launch API');
    }
  }

  if (typeof params.client.launchOrganizationCollaboration === 'function') {
    const collabInspection = await params.client.launchOrganizationCollaboration(
      organizationId,
      payload,
      params.signal,
    );
    return {
      run: { dagRunId: collabInspection.session.collabSessionId },
      collabInspection,
    };
  }

  if (typeof params.client.launchDagRun === 'function') {
    const legacyPayload = buildLegacyFallbackDagRequest(params, payload);
    const legacyLaunch = await params.client.launchDagRun(workspaceId, legacyPayload, params.signal);
    return {
      run: { dagRunId: legacyLaunch.run.dagRunId },
      legacyLaunch,
    };
  }

  throw new Error('Gateway client does not support launching organization collaborations');
}
