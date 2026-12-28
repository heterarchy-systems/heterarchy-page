// Domain client (organizationClient) — split from src/renderer/api/gatewayClient.ts.

import { assertNativeTeamDeleted, decodeCreateNativeOrganizationResponse, decodeDeleteOrganizationResponse, decodeNativeOrganizationLedger, decodeNativeTeamMutationResponse, decodeProjectOrganization, decodeProjectOrganizationsResponse } from '../nativeOrganizationDecoders';
import { assertExpectedTeamRevision, assertNativeTeamCreateBody, buildCreateNativeTeamWireBody, buildMutateNativeTeamWireBody, consoleOrganizationDeletePath, organizationLedgerPath, organizationTeamActionPath, organizationTeamsPath, projectOrganizationPath, projectOrganizationsPath } from '../nativeOrganizationWire';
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
import type { AddNativeTeamMemberRequest, CreateNativeOrganizationRequest, CreateNativeOrganizationResponse, CreateNativeTeamRequest, DeleteOrganizationResponse, NativeOrganizationLedger, NativeTeamMutationResponse, ProjectOrganization, ProjectOrganizationsResponse, RemoveNativeTeamMemberRequest, DeleteNativeTeamRequest } from '../nativeOrganizationTypes';
import type { NativeTeamMemberAction } from '../nativeOrganizationWire';
import type { OrchestratorAdvanceResponse, OrchestratorDecision, OrchestratorDecisionResolveBody, OrchestratorDecisionResolveResponse, OrchestratorGovernance, OrchestratorMotion, OrchestratorRecallOpenBody, OrchestratorRecallOpenResponse, OrchestratorSelection } from '../orchestratorGovernanceTypes';
import type { DeleteOrganizationCollabResponse, OrganizationCollabInspection, OrganizationCollabLaunchRequest, OrganizationCollabListResponse } from '../organizationCollabTypes';
import type { GovernanceAdvanceBody, OpenRecallBody, OrganizationGovernanceAdvanceResponse, OrganizationGovernanceMutationResponse, OrganizationMotion, OrganizationTeamGovernance } from '../organizationGovernanceTypes';
import type { MissionCommand, OrganizationMission, OrganizationMissionList, OrganizationMissionMutationResponse } from '../organizationMissionTypes';
import type { OwnerDecisionResolveBody, OwnerDecisionResolveResponse, SuccessorSelection } from '../organizationSuccessionTypes';
import type { OwnerDecisionInbox } from '../ownerDecisionInboxTypes';
import type { ProjectSituationBoardResponse } from '../situationBoardTypes';
import type { GatewayClientContext } from './clientContext';

export async function getProjectOrganization(ctx: GatewayClientContext, projectId: string, signal?: AbortSignal): Promise<ProjectOrganization> {
    const raw = await ctx.requestJson('GET', projectOrganizationPath(projectId), undefined, signal);
    return decodeProjectOrganization(raw, projectId);
  }

export async function fetchProjectOrganizations(ctx: GatewayClientContext, projectId: string, signal?: AbortSignal): Promise<ProjectOrganizationsResponse> {
    const raw = await ctx.requestJson('GET', projectOrganizationsPath(projectId), undefined, signal);
    return decodeProjectOrganizationsResponse(raw, projectId);
  }

export async function deleteOrganization(ctx: GatewayClientContext, organizationId: string, signal?: AbortSignal): Promise<DeleteOrganizationResponse> {
    const raw = await ctx.requestJson('DELETE', consoleOrganizationDeletePath(organizationId), undefined, signal);
    return decodeDeleteOrganizationResponse(raw);
  }

export async function createProjectOrganization(ctx: GatewayClientContext, projectId: string, request: CreateNativeOrganizationRequest, signal?: AbortSignal): Promise<CreateNativeOrganizationResponse> {
    const raw = await ctx.requestJson('POST', `${projectOrganizationPath(projectId)}/create`, request, signal);
    return decodeCreateNativeOrganizationResponse(raw, request);
  }

export async function getNativeOrganizationLedger(ctx: GatewayClientContext, organizationId: string, signal?: AbortSignal): Promise<NativeOrganizationLedger> {
    const raw = await ctx.requestJson('GET', organizationLedgerPath(organizationId), undefined, signal);
    return decodeNativeOrganizationLedger(raw, organizationId);
  }

export async function createNativeTeam(ctx: GatewayClientContext, organizationId: string, request: CreateNativeTeamRequest, signal?: AbortSignal): Promise<NativeTeamMutationResponse> {
    assertNativeTeamCreateBody(request);
    const raw = await ctx.requestJson('POST', organizationTeamsPath(organizationId), buildCreateNativeTeamWireBody(request), signal);
    return decodeNativeTeamMutationResponse(raw, organizationId, request.teamId);
  }

export async function deleteNativeTeam(ctx: GatewayClientContext, organizationId: string, teamId: string, request: DeleteNativeTeamRequest, signal?: AbortSignal): Promise<void> {
    assertExpectedTeamRevision(request.expectedTeamRevision);
    const raw = await ctx.requestJson('POST', organizationTeamActionPath(organizationId, teamId, 'delete'), request, signal);
    assertNativeTeamDeleted(raw, organizationId, teamId);
  }

export async function mutateNativeTeam(ctx: GatewayClientContext, organizationId: string, teamId: string, action: NativeTeamMemberAction, request: AddNativeTeamMemberRequest | RemoveNativeTeamMemberRequest, signal?: AbortSignal): Promise<NativeTeamMutationResponse> {
    assertExpectedTeamRevision(request.expectedTeamRevision);
    const raw = await ctx.requestJson('POST', organizationTeamActionPath(organizationId, teamId, action), buildMutateNativeTeamWireBody(action, request), signal);
    return decodeNativeTeamMutationResponse(raw, organizationId, teamId);
  }

export async function listOrganizationMissions(ctx: GatewayClientContext, organizationId: string, teamId: string, signal?: AbortSignal): Promise<OrganizationMissionList> {
    const raw = await ctx.requestJson('GET', organizationMissionsPath(organizationId, teamId), undefined, signal);
    return decodeOrganizationMissionList(raw, teamId);
  }

export function launchOrganizationCollaboration(ctx: GatewayClientContext, organizationId: string, request: OrganizationCollabLaunchRequest, signal?: AbortSignal): Promise<OrganizationCollabInspection> {
    return postOrganizationCollaborationLaunch(ctx.requestJson, organizationId, request, signal);
  }

export function listOrganizationCollaborations(ctx: GatewayClientContext, organizationId: string, limit?: number, signal?: AbortSignal): Promise<OrganizationCollabListResponse> {
    return fetchOrganizationCollaborations(ctx.requestJson, organizationId, limit, signal);
  }

export function inspectOrganizationCollaboration(ctx: GatewayClientContext, organizationId: string, collabSessionId: string, signal?: AbortSignal): Promise<OrganizationCollabInspection> {
    return fetchOrganizationCollaborationDetail(ctx.requestJson, organizationId, collabSessionId, signal);
  }

export function deleteOrganizationCollaboration(ctx: GatewayClientContext, organizationId: string, collabSessionId: string, signal?: AbortSignal): Promise<DeleteOrganizationCollabResponse> {
    return deleteOrganizationCollaborationCommand(ctx.requestJson, organizationId, collabSessionId, signal);
  }

export async function getOrganizationMission(ctx: GatewayClientContext, organizationId: string, teamId: string, missionId: string, signal?: AbortSignal): Promise<OrganizationMission> {
    const raw = await ctx.requestJson('GET', organizationMissionPath(organizationId, teamId, missionId), undefined, signal);
    return decodeOrganizationMissionDetail(raw, { organizationId, teamId, missionId });
  }

export async function sendOrganizationMissionCommand(ctx: GatewayClientContext, organizationId: string, teamId: string, command: MissionCommand, signal?: AbortSignal): Promise<OrganizationMissionMutationResponse> {
    const { path, body, missionId } = missionCommandRequest(organizationId, teamId, command);
    const raw = await ctx.requestJson('POST', path, body, signal);
    return decodeOrganizationMissionMutation(raw, { organizationId, teamId, missionId });
  }

export async function getOrganizationTeamGovernance(ctx: GatewayClientContext, organizationId: string, teamId: string, signal?: AbortSignal): Promise<OrganizationTeamGovernance> {
    const raw = await ctx.requestJson('GET', organizationGovernancePath(organizationId, teamId), undefined, signal);
    return decodeOrganizationTeamGovernance(raw, teamId);
  }

export async function getOrganizationMotion(ctx: GatewayClientContext, organizationId: string, teamId: string, motionId: string, signal?: AbortSignal): Promise<OrganizationMotion> {
    const raw = await ctx.requestJson('GET', organizationMotionPath(organizationId, teamId, motionId), undefined, signal);
    return decodeOrganizationMotionDetail(raw, { organizationId, teamId, motionId });
  }

export async function openOrganizationRecall(ctx: GatewayClientContext, organizationId: string, teamId: string, body: OpenRecallBody, signal?: AbortSignal): Promise<OrganizationGovernanceMutationResponse> {
    const request = openRecallRequest(organizationId, teamId, body);
    const raw = await ctx.requestJson('POST', request.path, request.body, signal);
    return decodeOrganizationGovernanceMutation(raw, { organizationId, teamId, motionId: body.motionId });
  }

export async function advanceOrganizationGovernance(ctx: GatewayClientContext, organizationId: string, teamId: string, body: GovernanceAdvanceBody, signal?: AbortSignal): Promise<OrganizationGovernanceAdvanceResponse> {
    const raw = await ctx.requestJson('POST', governanceAdvancePath(organizationId, teamId), { requestId: body.requestId }, signal);
    return decodeOrganizationGovernanceAdvance(raw, { teamId, requestId: body.requestId });
  }

export async function getOrganizationSuccessorSelection(ctx: GatewayClientContext, organizationId: string, teamId: string, selectionId: string, signal?: AbortSignal): Promise<SuccessorSelection> {
    const raw = await ctx.requestJson('GET', successorSelectionPath(organizationId, teamId, selectionId), undefined, signal);
    return decodeOrganizationSuccessorSelection(raw, { organizationId, teamId, selectionId });
  }

export async function resolveOrganizationOwnerDecision(ctx: GatewayClientContext, organizationId: string, teamId: string, decisionId: string, body: OwnerDecisionResolveBody, signal?: AbortSignal): Promise<OwnerDecisionResolveResponse> {
    const wire = { requestId: body.requestId, resolution: body.resolution };
    const raw = await ctx.requestJson('POST', ownerDecisionResolvePath(organizationId, teamId, decisionId), wire, signal);
    return decodeOwnerDecisionResolve(raw, decisionId);
  }

export async function getOwnerDecisionInbox(ctx: GatewayClientContext, signal?: AbortSignal): Promise<OwnerDecisionInbox> {
    const raw = await ctx.requestJson('GET', '/orchestrations/owner-decisions', undefined, signal);
    return decodeOwnerDecisionInbox(raw);
  }

export async function getProjectSituationBoard(ctx: GatewayClientContext, projectId: string, signal?: AbortSignal): Promise<ProjectSituationBoardResponse> {
    const path = `/orchestrations/projects/${encodeURIComponent(projectId)}/situation-board`;
    const raw = await ctx.requestJson('GET', path, undefined, signal);
    return decodeProjectSituationBoardResponse(raw, projectId);
  }

export async function getOrchestratorGovernance(ctx: GatewayClientContext, organizationId: string, signal?: AbortSignal): Promise<OrchestratorGovernance> {
    const raw = await ctx.requestJson('GET', orchestratorGovernancePath(organizationId), undefined, signal);
    return decodeOrchestratorGovernance(raw, organizationId);
  }

export async function getOrchestratorMotion(ctx: GatewayClientContext, organizationId: string, motionId: string, signal?: AbortSignal): Promise<OrchestratorMotion> {
    const raw = await ctx.requestJson('GET', orchestratorMotionPath(organizationId, motionId), undefined, signal);
    return decodeOrchestratorMotionDetail(raw, { organizationId, motionId });
  }

export async function getOrchestratorSelection(ctx: GatewayClientContext, organizationId: string, selectionId: string, signal?: AbortSignal): Promise<OrchestratorSelection> {
    const raw = await ctx.requestJson('GET', orchestratorSelectionPath(organizationId, selectionId), undefined, signal);
    return decodeOrchestratorSelectionDetail(raw, { organizationId, selectionId });
  }

export async function openOrchestratorRecall(ctx: GatewayClientContext, organizationId: string, body: OrchestratorRecallOpenBody, signal?: AbortSignal): Promise<OrchestratorRecallOpenResponse> {
    const request = orchestratorRecallOpenRequest(organizationId, body);
    const raw = await ctx.requestJson('POST', request.path, request.body, signal);
    return decodeOrchestratorRecallOpen(raw, organizationId);
  }

export async function advanceOrchestratorGovernance(ctx: GatewayClientContext, organizationId: string, body: GovernanceAdvanceBody, signal?: AbortSignal): Promise<OrchestratorAdvanceResponse> {
    const raw = await ctx.requestJson('POST', orchestratorAdvancePath(organizationId), { requestId: body.requestId }, signal);
    return decodeOrchestratorAdvance(raw, { organizationId, requestId: body.requestId });
  }

export async function resolveOrchestratorDecision(ctx: GatewayClientContext, organizationId: string, decision: Pick<OrchestratorDecision, 'decisionId' | 'allowedResolutions' | 'appointment'>, body: OrchestratorDecisionResolveBody, signal?: AbortSignal): Promise<OrchestratorDecisionResolveResponse> {
    const request = orchestratorDecisionResolveRequest(organizationId, decision, body);
    const raw = await ctx.requestJson('POST', request.path, request.body, signal);
    return decodeOrchestratorDecisionResolve(raw, decision.decisionId);
  }
