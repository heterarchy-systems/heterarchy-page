// Domain client (organizationClient) — split from src/renderer/api/gatewayClient.ts.

import { decodeCreateNativeOrganizationResponse, decodeDeleteOrganizationRecordsResponse, decodeDeleteOrganizationResponse, decodeNativeOrganizationLedger, decodeNativeTeamMutationResponse, decodeProjectOrganization, decodeProjectOrganizationsResponse } from '../nativeOrganizationDecoders';
import { CONSOLE_ORGANIZATION_RECORDS_DELETE_PATH, assertExpectedTeamRevision, assertNativeTeamCreateBody, buildCreateNativeTeamWireBody, buildMutateNativeTeamWireBody, consoleOrganizationDeletePath, organizationLedgerPath, organizationTeamActionPath, organizationTeamsPath, projectOrganizationPath, projectOrganizationsPath } from '../nativeOrganizationWire';
import { decodeOrchestratorAdvance, decodeOrchestratorDecisionResolve, decodeOrchestratorGovernance, decodeOrchestratorMotionDetail, decodeOrchestratorRecallOpen, decodeOrchestratorSelectionDetail } from '../orchestratorGovernanceDecoders';
import { orchestratorAdvancePath, orchestratorDecisionResolveRequest, orchestratorGovernancePath, orchestratorMotionPath, orchestratorRecallOpenRequest, orchestratorSelectionPath } from '../orchestratorGovernanceWire';
import { deleteOrganizationCollaborationCommand, fetchOrganizationCollaborationDetail, fetchOrganizationCollaborations, postOrganizationCollaborationLaunch } from '../organizationCollabCommands';
import { decodeOrganizationGovernanceAdvance, decodeOrganizationGovernanceMutation, decodeOrganizationMotionDetail, decodeOrganizationTeamGovernance } from '../organizationGovernanceDecoders';
import { governanceAdvancePath, openRecallRequest, organizationGovernancePath, organizationMotionPath, ownerDecisionResolvePath, successorSelectionPath } from '../organizationGovernanceWire';
import { decodeOrganizationMissionDetail, decodeOrganizationMissionList, decodeOrganizationMissionMutation } from '../organizationMissionDecoders';
import { missionCommandRequest, organizationMissionPath, organizationMissionsPath } from '../organizationMissionWire';
import { decodeOrganizationSuccessorSelection, decodeOwnerDecisionResolve } from '../organizationSuccessionDecoders';
import { decodeOwnerDecisionInbox } from '../ownerDecisionInboxDecoders';
import { decodeProjectSituationBoardResponse } from '../situationBoardDecoders';
import type { AddNativeTeamMemberRequest, CreateNativeOrganizationRequest, CreateNativeOrganizationResponse, CreateNativeTeamRequest, DeleteOrganizationRecordsResponse, DeleteOrganizationResponse, NativeOrganizationLedger, NativeTeamMutationResponse, ProjectOrganization, ProjectOrganizationsResponse, RemoveNativeTeamMemberRequest, RetireNativeTeamRequest } from '../nativeOrganizationTypes';
import type { NativeTeamAction } from '../nativeOrganizationWire';
import type { OrchestratorAdvanceResponse, OrchestratorDecision, OrchestratorDecisionResolveBody, OrchestratorDecisionResolveResponse, OrchestratorGovernance, OrchestratorMotion, OrchestratorRecallOpenBody, OrchestratorRecallOpenResponse, OrchestratorSelection } from '../orchestratorGovernanceTypes';
import type { DeleteOrganizationCollabResponse, OrganizationCollabInspection, OrganizationCollabLaunchRequest, OrganizationCollabListResponse } from '../organizationCollabTypes';
import type { GovernanceAdvanceBody, OpenRecallBody, OrganizationGovernanceAdvanceResponse, OrganizationGovernanceMutationResponse, OrganizationMotion, OrganizationTeamGovernance } from '../organizationGovernanceTypes';
import type { MissionCommand, OrganizationMission, OrganizationMissionList, OrganizationMissionMutationResponse } from '../organizationMissionTypes';
import type { OwnerDecisionResolveBody, OwnerDecisionResolveResponse, SuccessorSelection } from '../organizationSuccessionTypes';
import type { OwnerDecisionInbox } from '../ownerDecisionInboxTypes';
import type { ProjectSituationBoardResponse } from '../situationBoardTypes';
import type { GatewayClientContext } from './clientContext';

export async function getProjectOrganization(ctx: GatewayClientContext, projectId: string, signal?: AbortSignal): Promise<ProjectOrganization> {
    const raw = await ctx.requestJson('GET', projectOrganizationPath(projectId), 'orchestration', undefined, signal);
    return decodeProjectOrganization(raw, projectId);
  }

export async function fetchProjectOrganizations(ctx: GatewayClientContext, projectId: string, signal?: AbortSignal): Promise<ProjectOrganizationsResponse> {
    const raw = await ctx.requestJson('GET', projectOrganizationsPath(projectId), 'orchestration', undefined, signal);
    return decodeProjectOrganizationsResponse(raw, projectId);
  }

export async function deleteOrganization(ctx: GatewayClientContext, organizationId: string, signal?: AbortSignal): Promise<DeleteOrganizationResponse> {
    const raw = await ctx.requestJson('DELETE', consoleOrganizationDeletePath(organizationId), 'none', undefined, signal);
    return decodeDeleteOrganizationResponse(raw);
  }

export async function deleteOrganizationRecords(ctx: GatewayClientContext, organizationIds: readonly string[], workspaceId?: string | null, signal?: AbortSignal): Promise<DeleteOrganizationRecordsResponse> {
    const body = { workspace_id: workspaceId ?? null, organization_ids: [...organizationIds] };
    const raw = await ctx.requestJson('POST', CONSOLE_ORGANIZATION_RECORDS_DELETE_PATH, 'none', body, signal);
    return decodeDeleteOrganizationRecordsResponse(raw);
  }

export async function createProjectOrganization(ctx: GatewayClientContext, projectId: string, request: CreateNativeOrganizationRequest, signal?: AbortSignal): Promise<CreateNativeOrganizationResponse> {
    const raw = await ctx.requestJson('POST', `${projectOrganizationPath(projectId)}/create`, 'project-provision', request, signal);
    return decodeCreateNativeOrganizationResponse(raw, request);
  }

export async function getNativeOrganizationLedger(ctx: GatewayClientContext, organizationId: string, signal?: AbortSignal): Promise<NativeOrganizationLedger> {
    const raw = await ctx.requestJson('GET', organizationLedgerPath(organizationId), 'orchestration', undefined, signal);
    return decodeNativeOrganizationLedger(raw, organizationId);
  }

export async function createNativeTeam(ctx: GatewayClientContext, organizationId: string, request: CreateNativeTeamRequest, signal?: AbortSignal): Promise<NativeTeamMutationResponse> {
    assertNativeTeamCreateBody(request);
    const raw = await ctx.requestJson('POST', organizationTeamsPath(organizationId), 'orchestration', buildCreateNativeTeamWireBody(request), signal);
    return decodeNativeTeamMutationResponse(raw, organizationId, request.teamId);
  }

export async function mutateNativeTeam(ctx: GatewayClientContext, organizationId: string, teamId: string, action: NativeTeamAction, request: AddNativeTeamMemberRequest | RemoveNativeTeamMemberRequest | RetireNativeTeamRequest, signal?: AbortSignal): Promise<NativeTeamMutationResponse> {
    assertExpectedTeamRevision(request.expectedTeamRevision);
    const raw = await ctx.requestJson('POST', organizationTeamActionPath(organizationId, teamId, action), 'orchestration', buildMutateNativeTeamWireBody(action, request), signal);
    return decodeNativeTeamMutationResponse(raw, organizationId, teamId);
  }

export async function listOrganizationMissions(ctx: GatewayClientContext, organizationId: string, teamId: string, signal?: AbortSignal): Promise<OrganizationMissionList> {
    const raw = await ctx.requestJson('GET', organizationMissionsPath(organizationId, teamId), 'orchestration', undefined, signal);
    return decodeOrganizationMissionList(raw, teamId);
  }

export function launchOrganizationCollaboration(ctx: GatewayClientContext, organizationId: string, request: OrganizationCollabLaunchRequest, signal?: AbortSignal): Promise<OrganizationCollabInspection> {
    return postOrganizationCollaborationLaunch((m, p, a, b, s) => ctx.requestJson(m, p, a, b, s), organizationId, request, signal);
  }

export function listOrganizationCollaborations(ctx: GatewayClientContext, organizationId: string, limit?: number, signal?: AbortSignal): Promise<OrganizationCollabListResponse> {
    return fetchOrganizationCollaborations((m, p, a, b, s) => ctx.requestJson(m, p, a, b, s), organizationId, limit, signal);
  }

export function inspectOrganizationCollaboration(ctx: GatewayClientContext, organizationId: string, collabSessionId: string, signal?: AbortSignal): Promise<OrganizationCollabInspection> {
    return fetchOrganizationCollaborationDetail((m, p, a, b, s) => ctx.requestJson(m, p, a, b, s), organizationId, collabSessionId, signal);
  }

export function deleteOrganizationCollaboration(ctx: GatewayClientContext, organizationId: string, collabSessionId: string, signal?: AbortSignal): Promise<DeleteOrganizationCollabResponse> {
    return deleteOrganizationCollaborationCommand((m, p, a, b, s) => ctx.requestJson(m, p, a, b, s), organizationId, collabSessionId, signal);
  }

export async function getOrganizationMission(ctx: GatewayClientContext, organizationId: string, teamId: string, missionId: string, signal?: AbortSignal): Promise<OrganizationMission> {
    const raw = await ctx.requestJson('GET', organizationMissionPath(organizationId, teamId, missionId), 'orchestration', undefined, signal);
    return decodeOrganizationMissionDetail(raw, { organizationId, teamId, missionId });
  }

export async function sendOrganizationMissionCommand(ctx: GatewayClientContext, organizationId: string, teamId: string, command: MissionCommand, signal?: AbortSignal): Promise<OrganizationMissionMutationResponse> {
    const { path, body, missionId } = missionCommandRequest(organizationId, teamId, command);
    const raw = await ctx.requestJson('POST', path, 'orchestration', body, signal);
    return decodeOrganizationMissionMutation(raw, { organizationId, teamId, missionId });
  }

export async function getOrganizationTeamGovernance(ctx: GatewayClientContext, organizationId: string, teamId: string, signal?: AbortSignal): Promise<OrganizationTeamGovernance> {
    const raw = await ctx.requestJson('GET', organizationGovernancePath(organizationId, teamId), 'orchestration', undefined, signal);
    return decodeOrganizationTeamGovernance(raw, teamId);
  }

export async function getOrganizationMotion(ctx: GatewayClientContext, organizationId: string, teamId: string, motionId: string, signal?: AbortSignal): Promise<OrganizationMotion> {
    const raw = await ctx.requestJson('GET', organizationMotionPath(organizationId, teamId, motionId), 'orchestration', undefined, signal);
    return decodeOrganizationMotionDetail(raw, { organizationId, teamId, motionId });
  }

export async function openOrganizationRecall(ctx: GatewayClientContext, organizationId: string, teamId: string, body: OpenRecallBody, signal?: AbortSignal): Promise<OrganizationGovernanceMutationResponse> {
    const request = openRecallRequest(organizationId, teamId, body);
    const raw = await ctx.requestJson('POST', request.path, 'orchestration', request.body, signal);
    return decodeOrganizationGovernanceMutation(raw, { organizationId, teamId, motionId: body.motionId });
  }

export async function advanceOrganizationGovernance(ctx: GatewayClientContext, organizationId: string, teamId: string, body: GovernanceAdvanceBody, signal?: AbortSignal): Promise<OrganizationGovernanceAdvanceResponse> {
    const raw = await ctx.requestJson('POST', governanceAdvancePath(organizationId, teamId), 'orchestration', { requestId: body.requestId }, signal);
    return decodeOrganizationGovernanceAdvance(raw, { teamId, requestId: body.requestId });
  }

export async function getOrganizationSuccessorSelection(ctx: GatewayClientContext, organizationId: string, teamId: string, selectionId: string, signal?: AbortSignal): Promise<SuccessorSelection> {
    const raw = await ctx.requestJson('GET', successorSelectionPath(organizationId, teamId, selectionId), 'orchestration', undefined, signal);
    return decodeOrganizationSuccessorSelection(raw, { organizationId, teamId, selectionId });
  }

export async function resolveOrganizationOwnerDecision(ctx: GatewayClientContext, organizationId: string, teamId: string, decisionId: string, body: OwnerDecisionResolveBody, signal?: AbortSignal): Promise<OwnerDecisionResolveResponse> {
    const wire = { requestId: body.requestId, resolution: body.resolution };
    const raw = await ctx.requestJson('POST', ownerDecisionResolvePath(organizationId, teamId, decisionId), 'orchestration', wire, signal);
    return decodeOwnerDecisionResolve(raw, decisionId);
  }

export async function getOwnerDecisionInbox(ctx: GatewayClientContext, signal?: AbortSignal): Promise<OwnerDecisionInbox> {
    const raw = await ctx.requestJson('GET', '/orchestrations/owner-decisions', 'orchestration', undefined, signal);
    return decodeOwnerDecisionInbox(raw);
  }

export async function getProjectSituationBoard(ctx: GatewayClientContext, projectId: string, signal?: AbortSignal): Promise<ProjectSituationBoardResponse> {
    const path = `/orchestrations/projects/${encodeURIComponent(projectId)}/situation-board`;
    const raw = await ctx.requestJson('GET', path, 'orchestration', undefined, signal);
    return decodeProjectSituationBoardResponse(raw, projectId);
  }

export async function getOrchestratorGovernance(ctx: GatewayClientContext, organizationId: string, signal?: AbortSignal): Promise<OrchestratorGovernance> {
    const raw = await ctx.requestJson('GET', orchestratorGovernancePath(organizationId), 'orchestration', undefined, signal);
    return decodeOrchestratorGovernance(raw, organizationId);
  }

export async function getOrchestratorMotion(ctx: GatewayClientContext, organizationId: string, motionId: string, signal?: AbortSignal): Promise<OrchestratorMotion> {
    const raw = await ctx.requestJson('GET', orchestratorMotionPath(organizationId, motionId), 'orchestration', undefined, signal);
    return decodeOrchestratorMotionDetail(raw, { organizationId, motionId });
  }

export async function getOrchestratorSelection(ctx: GatewayClientContext, organizationId: string, selectionId: string, signal?: AbortSignal): Promise<OrchestratorSelection> {
    const raw = await ctx.requestJson('GET', orchestratorSelectionPath(organizationId, selectionId), 'orchestration', undefined, signal);
    return decodeOrchestratorSelectionDetail(raw, { organizationId, selectionId });
  }

export async function openOrchestratorRecall(ctx: GatewayClientContext, organizationId: string, body: OrchestratorRecallOpenBody, signal?: AbortSignal): Promise<OrchestratorRecallOpenResponse> {
    const request = orchestratorRecallOpenRequest(organizationId, body);
    const raw = await ctx.requestJson('POST', request.path, 'orchestration', request.body, signal);
    return decodeOrchestratorRecallOpen(raw, organizationId);
  }

export async function advanceOrchestratorGovernance(ctx: GatewayClientContext, organizationId: string, body: GovernanceAdvanceBody, signal?: AbortSignal): Promise<OrchestratorAdvanceResponse> {
    const raw = await ctx.requestJson('POST', orchestratorAdvancePath(organizationId), 'orchestration', { requestId: body.requestId }, signal);
    return decodeOrchestratorAdvance(raw, { organizationId, requestId: body.requestId });
  }

export async function resolveOrchestratorDecision(ctx: GatewayClientContext, organizationId: string, decision: Pick<OrchestratorDecision, 'decisionId' | 'allowedResolutions' | 'appointment'>, body: OrchestratorDecisionResolveBody, signal?: AbortSignal): Promise<OrchestratorDecisionResolveResponse> {
    const request = orchestratorDecisionResolveRequest(organizationId, decision, body);
    const raw = await ctx.requestJson('POST', request.path, 'orchestration', request.body, signal);
    return decodeOrchestratorDecisionResolve(raw, decision.decisionId);
  }
