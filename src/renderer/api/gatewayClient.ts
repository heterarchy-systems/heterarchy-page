/**
 * Typed HTTP + SSE client facade for `heterarchy-gateway` (default `http://127.0.0.1:7979`).
 *
 * Domain endpoints live in `./clients/*`.
 */

import * as forgeClient from './clients/forgeClient';
import * as dagRunClient from './clients/dagRunClient';
import * as discussionClient from './clients/discussionClient';
import * as brokerAndCliClient from './clients/brokerAndCliClient';
import * as consoleChatClient from './clients/consoleChatClient';
import * as organizationClient from './clients/organizationClient';
import { parseJsonText } from '../../shared/decode';
import { decodeModelCatalogResponse } from '../config/modelCatalogDecode';
import { createConsoleSchedule, deleteConsoleSkillPackage, fetchConsoleSchedules, fetchConsoleSkillPackages, toggleConsoleSchedule, upsertConsoleSkillPackage } from './consoleCatalogClient';
import { decodeDaemonLogsResponse, decodeHealthzResponse } from './decoders';
import { DEFAULT_GATEWAY_BASE_URL, GATEWAY_DEV_PROXY_PREFIX, GatewayHttpError, GatewayOfflineError, extractGatewayError, isAbortError, normalizeBaseUrl, resolveBrowserGatewayClientOptions, resolveDesktopGatewayClientSwap } from './gatewayErrors';
import { buildGatewayHeaders, createGatewayAxiosInstance } from './gatewayTransport';
import { decodeSchedulesResponse } from './scheduledDecoders';
import { buildUpdateScheduleWireBody } from './scheduledWireHelpers';
import { applyConsoleTeamPreset, deleteConsoleTeamPreset, fetchConsoleTeamPresets, upsertConsoleTeamPreset } from './teamPresetClient';
import { AxiosHeaders } from 'axios';
import type { DagRunId, GoalId, LocationId, LocationRevision, ProfileId, ProfileRevision, SnapshotId, WorkspaceId } from '../../shared/ids';
import type { ModelCatalogConfig } from '../config/modelCatalogDecode';
import type { ScopeReadback } from './projectScopeReadback';
import type { GatewayClientContext } from './clients/clientContext';
import type { ConsoleCatalogRequestJsonFn } from './consoleCatalogClient';
import type { DagRunUsage } from './dagRunUsage';
import type { GatewayAuthConfig, GatewayClientOptions } from './gatewayErrors';
import type { GatewayAuthMode } from './gatewayTransport';
import type { AddNativeTeamMemberRequest, CreateNativeOrganizationRequest, CreateNativeOrganizationResponse, CreateNativeTeamRequest, DeleteOrganizationRecordsResponse, DeleteOrganizationResponse, NativeOrganizationLedger, NativeTeamMutationResponse, ProjectOrganization, ProjectOrganizationsResponse, RemoveNativeTeamMemberRequest, RetireNativeTeamRequest } from './nativeOrganizationTypes';
import type { NativeTeamAction } from './nativeOrganizationWire';
import type { OrchestratorAdvanceResponse, OrchestratorDecision, OrchestratorDecisionResolveBody, OrchestratorDecisionResolveResponse, OrchestratorGovernance, OrchestratorMotion, OrchestratorRecallOpenBody, OrchestratorRecallOpenResponse, OrchestratorSelection } from './orchestratorGovernanceTypes';
import type { DeleteOrganizationCollabResponse, OrganizationCollabInspection, OrganizationCollabLaunchRequest, OrganizationCollabListResponse } from './organizationCollabTypes';
import type { GovernanceAdvanceBody, OpenRecallBody, OrganizationGovernanceAdvanceResponse, OrganizationGovernanceMutationResponse, OrganizationMotion, OrganizationTeamGovernance } from './organizationGovernanceTypes';
import type { MissionCommand, OrganizationMission, OrganizationMissionList, OrganizationMissionMutationResponse } from './organizationMissionTypes';
import type { OwnerDecisionResolveBody, OwnerDecisionResolveResponse, SuccessorSelection } from './organizationSuccessionTypes';
import type { OwnerDecisionInbox } from './ownerDecisionInboxTypes';
import type { ConsoleRuntimeSettingsResponse, UpdateConsoleRuntimeSettingsRequest } from './runtimeSettingsHelpers';
import type { ProjectSituationBoardResponse } from './situationBoardTypes';
import type { PurgeExecutionSnapshotsRequest, PurgeExecutionSnapshotsResponse } from './snapshotOutputHelpers';
import type { ApplyTeamPresetRequest, ApplyTeamPresetResponse, TeamPresetsResponse, UpsertTeamPresetRequest } from './teamPresetTypes';
import type { AgentProfile, BatchDeleteConsoleProjectsResponse, BrokerSettingsRequest, BrokerSettingsResponse, CliQuotasResponse, CliSettingsResponse, CliToolKey, CommitDiscussionAdrRequest, CommitDiscussionAdrResponse, ConsoleChatDeleteResponse, ConsoleChatLiveEvent, ConsoleChatRequest, ConsoleChatResponse, ConsoleChatStreamStartedEvent, ConsoleDagRunConvergenceResponse, ConsoleItemMetaListResponse, ConsoleLaunchDagRunRequest, ConsoleLaunchDagRunResponse, ConsoleMediaUploadItemRequest, ConsoleMediaUploadResponse, ConsoleNotificationItem, ConsoleNotificationListResponse, ConsoleNotificationMutationResponse, ConsoleNotificationPubSubEvent, ConsoleNotificationTriageResponse, ConsoleProjectItem, ConsoleProjectsResponse, ConvergeDagRunResponse, CreateDiscussionAdrDraftRequest, CreateDiscussionCompactionRequest, CreateDiscussionSessionRequest, CreateProfileRequest, CreateProfileResponse, CreateScheduleRequest, DaemonLogsResponse, DagRun, DagRunDriverControlResponse, DagRunEventsPage, DagRunInspection, DeleteDagRunResponse, DiscussionAdrDraftResponse, DiscussionDeleteResponse, DiscussionExtensionDecisionRequest, DiscussionHarnessTemplate, DiscussionListResponse, DiscussionPersonaDeleteResponse, DiscussionPersonaItem, DiscussionPersonaListResponse, DiscussionPlanHandoffResponse, DiscussionPlanHandoffStreamFrame, DiscussionScheduleHandoffResponse, DiscussionSessionResponse, DiscussionSourceSnippetResponse, DiscussionStreamFrame, EdgeDispatchedPromptReceipt, EnsureConsoleProjectScopeResponse, ExecutionSnapshotFilterParams, ForgeActivityListPayload, ForgeActivityListResult, ForgeDagCurrentResult, ForgeDagProgressRequest, ForgeDagProgressResponse, ForgeGoalListRequest, ForgeGoalListResponse, ForgeLocationEntry, ForgeWorkspaceEntry, ForgeWorkspaceScope, ForgeWriterLeaseGetRequest, ForgeWriterLeaseGetResult, ForkDiscussionSessionRequest, HealthzResponse, LaunchDagRunRequest, LaunchDagRunResponse, McpCliSyncOverviewResponse, McpRegistryPreflightResponse, MixedDagRunOverviewResponse, ModeratorSystemPromptDeleteResponse, ModeratorSystemPromptItem, ModeratorSystemPromptListResponse, OAuthMcpStatusResponse, OrchestrationSseMessage, OutputStreamFrame, PauseDagRunRequest, PlanDiscussionHandoffRequest, PostDagRunEventRequest, PostDagRunEventResponse, PreflightMcpRegistryRequest, PublishConsoleNotificationRequest, ReadDiscussionSourceSnippetRequest, RegisterWorkspaceScopeRequest, RegisteredWorkspaceScope, ResumeDagRunRequest, ResumeDiscussionSessionRequest, RetireProfileResponse, ScheduleApprovalDecision, ScheduleDiscussionHandoffRequest, ScheduleOccurrenceResolution, SchedulesResponse, SkillPackagesResponse, SubmitDiscussionInterventionOptions, SyncMcpServerCliTargetsRequest, TriageConsoleNotificationsRequest, UpdateDiscussionSessionRequest, UpdateProfileConfigRequest, UpdateProfileConfigResponse, UpdateScheduleRequest, UpsertConsoleItemMetaRequest, UpsertConsoleProjectRequest, UpsertDiscussionPersonaRequest, UpsertModeratorSystemPromptRequest, UpsertSkillPackageRequest, VerifyDiscussionCitationsRequest, VerifyDiscussionCitationsResponse, WorkspaceSkillsResponse } from './types';
import type { ListMcpRegistryOptions } from './wave2ConsoleClient';
import type { AutopilotPreflightCoverageRequest, AutopilotPreflightCoverageResponse, ConsoleDoctorActionRequest, ConsoleDoctorReceiptResponse, ConsoleMcpRegistryProbeResponse, ConsoleMcpRegistryResponse, ConsoleSystemHealthResponse, DagMemoryAdmissionReceipt, DecideDeferredMemoryRequest, DiscoveredMcpCandidatesResponse, PendingMemoryAdmissionsResponse, ResolveMcpRoleMountRequest, ResolveMcpRoleMountResponse, UpsertMcpRegistryServerRequest } from './wave2ConsoleTypes';
import type { AxiosInstance, AxiosResponse } from 'axios';

export {
  DEFAULT_GATEWAY_BASE_URL,
  GATEWAY_DEV_PROXY_PREFIX,
  GatewayHttpError,
  GatewayOfflineError,
  resolveBrowserGatewayClientOptions,
  resolveDesktopGatewayClientSwap,
  type GatewayAuthConfig,
  type GatewayClientOptions,
};

export class GatewayClient {
  public readonly baseUrl: string;
  public readonly displayUrl: string;
  public readonly axiosInstance: AxiosInstance;
  private readonly fetchFn: typeof fetch;
  private readonly getAuthFn: () => GatewayAuthConfig;
  private readonly ctx: GatewayClientContext;
  private readonly catalogReq: ConsoleCatalogRequestJsonFn;

  public constructor(options: GatewayClientOptions = {}) {
    this.baseUrl = normalizeBaseUrl(options.baseUrl);
    this.displayUrl = options.displayUrl !== undefined ? normalizeBaseUrl(options.displayUrl) : this.baseUrl;
    this.fetchFn = options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
    this.getAuthFn = options.getAuth ?? (() => ({}));
    this.axiosInstance = createGatewayAxiosInstance(this.baseUrl, (url, init, signal) => this.performFetch(url, init, signal));
    this.catalogReq = (m, p, a, b, s) => this.requestJson(m, p, a, b, s);
    this.ctx = { baseUrl: this.baseUrl, getAuth: this.getAuthFn, requestJson: (m, p, a, b, s) => this.requestJson(m, p, a, b, s), performFetch: (url, init, signal) => this.performFetch(url, init, signal) };
  }

  public async healthz(signal?: AbortSignal): Promise<HealthzResponse> {
    const raw = await this.requestJson('GET', '/healthz', 'none', undefined, signal);
    return decodeHealthzResponse(raw);
  }
  public async getModelCatalog(signal?: AbortSignal): Promise<ModelCatalogConfig> {
    const raw = await this.requestJson(
      'GET',
      '/diagnostics/console/model-catalog',
      'none',
      undefined,
      signal,
    );
    return decodeModelCatalogResponse(raw);
  }
  public async fetchDaemonLogs(
    tailLines = 120,
    signal?: AbortSignal,
  ): Promise<DaemonLogsResponse> {
    const bounded = Math.max(1, Math.min(500, Math.trunc(tailLines)));
    const raw = await this.requestJson(
      'GET',
      `/diagnostics/daemon-logs?tailLines=${String(bounded)}`,
      'none',
      undefined,
      signal,
    );
    return decodeDaemonLogsResponse(raw);
  }
  public fetchSkillPackages(signal?: AbortSignal): Promise<SkillPackagesResponse> {
    return fetchConsoleSkillPackages(this.catalogReq, signal);
  }
  public upsertSkillPackage(request: UpsertSkillPackageRequest, signal?: AbortSignal): Promise<SkillPackagesResponse> {
    return upsertConsoleSkillPackage(this.catalogReq, request, signal);
  }
  public deleteSkillPackage(packageId: string, signal?: AbortSignal): Promise<SkillPackagesResponse> {
    return deleteConsoleSkillPackage(this.catalogReq, packageId, signal);
  }
  public fetchTeamPresets(signal?: AbortSignal): Promise<TeamPresetsResponse> {
    return fetchConsoleTeamPresets(this.catalogReq, signal);
  }
  public upsertTeamPreset(request: UpsertTeamPresetRequest, signal?: AbortSignal): Promise<TeamPresetsResponse> {
    return upsertConsoleTeamPreset(this.catalogReq, request, signal);
  }
  public deleteTeamPreset(presetId: string, signal?: AbortSignal): Promise<TeamPresetsResponse> {
    return deleteConsoleTeamPreset(this.catalogReq, presetId, signal);
  }
  public applyTeamPreset(presetId: string, request: ApplyTeamPresetRequest, signal?: AbortSignal): Promise<ApplyTeamPresetResponse> {
    return applyConsoleTeamPreset(this.catalogReq, presetId, request, signal);
  }
  public fetchSchedules(signal?: AbortSignal): Promise<SchedulesResponse> {
    return fetchConsoleSchedules(this.catalogReq, signal);
  }
  public createSchedule(request: CreateScheduleRequest, signal?: AbortSignal): Promise<SchedulesResponse> {
    return createConsoleSchedule(this.catalogReq, request, signal);
  }
  public toggleSchedule(scheduleId: string, enabled: boolean, signal?: AbortSignal): Promise<SchedulesResponse> {
    return toggleConsoleSchedule(this.catalogReq, scheduleId, enabled, signal);
  }
  public async runScheduleNow(scheduleId: string, requestId: string, signal?: AbortSignal): Promise<SchedulesResponse> {
    return decodeSchedulesResponse(await this.requestJson('POST', `/diagnostics/console/schedules/${encodeURIComponent(scheduleId)}/run-now`, 'none', { request_id: requestId }, signal));
  }
  public async updateSchedule(scheduleId: string, request: UpdateScheduleRequest, signal?: AbortSignal): Promise<SchedulesResponse> {
    return decodeSchedulesResponse(await this.requestJson('PUT', `/diagnostics/console/schedules/${encodeURIComponent(scheduleId)}`, 'none', buildUpdateScheduleWireBody(request), signal));
  }
  public async decideScheduleApproval(scheduleId: string, decision: ScheduleApprovalDecision, signal?: AbortSignal): Promise<SchedulesResponse> {
    return decodeSchedulesResponse(await this.requestJson('POST', `/diagnostics/console/schedules/${encodeURIComponent(scheduleId)}/approval`, 'none', { decision }, signal));
  }
  public async resolveScheduleOccurrence(occurrenceId: string, resolution: ScheduleOccurrenceResolution, note: string | null = null, signal?: AbortSignal): Promise<SchedulesResponse> {
    return decodeSchedulesResponse(await this.requestJson('POST', `/diagnostics/console/schedule-runs/${encodeURIComponent(occurrenceId)}/resolve`, 'none', { resolution, note }, signal));
  }
  public async deleteSchedule(scheduleId: string, signal?: AbortSignal): Promise<SchedulesResponse> {
    return decodeSchedulesResponse(await this.requestJson('DELETE', `/diagnostics/console/schedules/${encodeURIComponent(scheduleId)}`, 'none', undefined, signal));
  }

  public uploadConsoleMedia(images: readonly ConsoleMediaUploadItemRequest[], signal?: AbortSignal): Promise<ConsoleMediaUploadResponse> { return consoleChatClient.uploadConsoleMedia(this.ctx, images, signal); }
  public sendConsoleChat(request: ConsoleChatRequest, signal?: AbortSignal): Promise<ConsoleChatResponse> { return consoleChatClient.sendConsoleChat(this.ctx, request, signal); }
  public sendConsoleChatStream(request: ConsoleChatRequest, onLiveEvent?: (event: ConsoleChatLiveEvent) => void, signal?: AbortSignal, onStarted?: (started: ConsoleChatStreamStartedEvent) => void): Promise<ConsoleChatResponse> { return consoleChatClient.sendConsoleChatStream(this.ctx, request, onLiveEvent, signal, onStarted); }
  public getConsoleChat(threadId: string, signal?: AbortSignal): Promise<ConsoleChatResponse> { return consoleChatClient.getConsoleChat(this.ctx, threadId, signal); }
  public deleteConsoleChatThread(threadId: string, signal?: AbortSignal): Promise<ConsoleChatDeleteResponse> { return consoleChatClient.deleteConsoleChatThread(this.ctx, threadId, signal); }
  public fetchConsoleItemMetadata(signal?: AbortSignal): Promise<ConsoleItemMetaListResponse> { return consoleChatClient.fetchConsoleItemMetadata(this.ctx, signal); }
  public upsertConsoleItemMetadata(request: UpsertConsoleItemMetaRequest, signal?: AbortSignal): Promise<ConsoleItemMetaListResponse> { return consoleChatClient.upsertConsoleItemMetadata(this.ctx, request, signal); }
  public fetchConsoleProjects(signal?: AbortSignal): Promise<ConsoleProjectsResponse> { return consoleChatClient.fetchConsoleProjects(this.ctx, signal); }
  public upsertConsoleProject(request: UpsertConsoleProjectRequest, signal?: AbortSignal): Promise<ConsoleProjectsResponse> { return consoleChatClient.upsertConsoleProject(this.ctx, request, signal); }
  public batchDeleteConsoleProjects(projectIds: readonly string[], signal?: AbortSignal, expected?: ConsoleProjectItem): Promise<BatchDeleteConsoleProjectsResponse> { return consoleChatClient.batchDeleteConsoleProjects(this.ctx, projectIds, signal, expected); }
  public readProjectScopeAttempt(project: ConsoleProjectItem, signal: AbortSignal): Promise<ScopeReadback | null> { return consoleChatClient.readProjectScopeAttempt(this.ctx, project, signal); }
  public ensureConsoleProjectScope(projectId: string, signal?: AbortSignal): Promise<EnsureConsoleProjectScopeResponse> { return consoleChatClient.ensureConsoleProjectScope(this.ctx, projectId, signal); }
  public createProfile(request: CreateProfileRequest, signal?: AbortSignal): Promise<CreateProfileResponse> { return brokerAndCliClient.createProfile(this.ctx, request, signal); }
  public retireProfile(profileId: ProfileId, expectedRevision: ProfileRevision, signal?: AbortSignal): Promise<RetireProfileResponse> { return brokerAndCliClient.retireProfile(this.ctx, profileId, expectedRevision, signal); }
  public updateAgentProfile(profileId: ProfileId, request: UpdateProfileConfigRequest, signal?: AbortSignal): Promise<UpdateProfileConfigResponse> { return brokerAndCliClient.updateAgentProfile(this.ctx, profileId, request, signal); }
  public getBrokerSettings(signal?: AbortSignal): Promise<BrokerSettingsResponse> { return brokerAndCliClient.getBrokerSettings(this.ctx, signal); }
  public probeBroker(signal?: AbortSignal): Promise<BrokerSettingsResponse> { return brokerAndCliClient.probeBroker(this.ctx, signal); }
  public recoverBrokerOwner(signal?: AbortSignal): Promise<BrokerSettingsResponse> { return brokerAndCliClient.recoverBrokerOwner(this.ctx, signal); }
  public saveBrokerSettings(request: BrokerSettingsRequest, signal?: AbortSignal): Promise<BrokerSettingsResponse> { return brokerAndCliClient.saveBrokerSettings(this.ctx, request, signal); }
  public getCliSettings(signal?: AbortSignal): Promise<CliSettingsResponse> { return brokerAndCliClient.getCliSettings(this.ctx, signal); }
  public getCliQuotas(signal: AbortSignal): Promise<CliQuotasResponse> { return brokerAndCliClient.getCliQuotas(this.ctx, signal); }
  public saveCliPath(tool: CliToolKey, path: string | null, signal?: AbortSignal): Promise<CliSettingsResponse> { return brokerAndCliClient.saveCliPath(this.ctx, tool, path, signal); }
  public updateCliEnabled(tool: CliToolKey, enabled: boolean, signal?: AbortSignal): Promise<CliSettingsResponse> { return brokerAndCliClient.updateCliEnabled(this.ctx, tool, enabled, signal); }
  public getOAuthMcpStatus(signal?: AbortSignal): Promise<OAuthMcpStatusResponse> { return brokerAndCliClient.getOAuthMcpStatus(this.ctx, signal); }
  public getRuntimeSettings(signal?: AbortSignal): Promise<ConsoleRuntimeSettingsResponse> { return brokerAndCliClient.getRuntimeSettings(this.ctx, signal); }
  public updateRuntimeSettings(request: UpdateConsoleRuntimeSettingsRequest, signal?: AbortSignal): Promise<ConsoleRuntimeSettingsResponse> { return brokerAndCliClient.updateRuntimeSettings(this.ctx, request, signal); }
  public getDiscussionHarnessTemplate(preset?: string | null, signal?: AbortSignal): Promise<DiscussionHarnessTemplate> { return discussionClient.getDiscussionHarnessTemplate(this.ctx, preset, signal); }
  public listDiscussionPersonas(signal?: AbortSignal): Promise<DiscussionPersonaListResponse> { return discussionClient.listDiscussionPersonas(this.ctx, signal); }
  public upsertDiscussionPersona(request: UpsertDiscussionPersonaRequest, signal?: AbortSignal): Promise<DiscussionPersonaItem> { return discussionClient.upsertDiscussionPersona(this.ctx, request, signal); }
  public deleteDiscussionPersona(personaId: string, signal?: AbortSignal): Promise<DiscussionPersonaDeleteResponse> { return discussionClient.deleteDiscussionPersona(this.ctx, personaId, signal); }
  public listModeratorSystemPrompts(signal?: AbortSignal): Promise<ModeratorSystemPromptListResponse> { return discussionClient.listModeratorSystemPrompts(this.ctx, signal); }
  public upsertModeratorSystemPrompt(request: UpsertModeratorSystemPromptRequest, signal?: AbortSignal): Promise<ModeratorSystemPromptItem> { return discussionClient.upsertModeratorSystemPrompt(this.ctx, request, signal); }
  public deleteModeratorSystemPrompt(promptId: string, signal?: AbortSignal): Promise<ModeratorSystemPromptDeleteResponse> { return discussionClient.deleteModeratorSystemPrompt(this.ctx, promptId, signal); }
  public listDiscussions(workspaceId?: string | null, signal?: AbortSignal): Promise<DiscussionListResponse> { return discussionClient.listDiscussions(this.ctx, workspaceId, signal); }
  public createDiscussion(request: CreateDiscussionSessionRequest, signal?: AbortSignal): Promise<DiscussionSessionResponse> { return discussionClient.createDiscussion(this.ctx, request, signal); }
  public getDiscussion(sessionId: string, signal?: AbortSignal): Promise<DiscussionSessionResponse> { return discussionClient.getDiscussion(this.ctx, sessionId, signal); }
  public updateDiscussion(sessionId: string, patch: UpdateDiscussionSessionRequest, signal?: AbortSignal): Promise<DiscussionSessionResponse> { return discussionClient.updateDiscussion(this.ctx, sessionId, patch, signal); }
  public deleteDiscussion(sessionId: string, signal?: AbortSignal): Promise<DiscussionDeleteResponse> { return discussionClient.deleteDiscussion(this.ctx, sessionId, signal); }
  public submitDiscussionIntervention(sessionId: string, text: string, signal?: AbortSignal, requestIdOrOptions?: string | SubmitDiscussionInterventionOptions): Promise<DiscussionSessionResponse> { return discussionClient.submitDiscussionIntervention(this.ctx, sessionId, text, signal, requestIdOrOptions); }
  public submitDiscussionExtensionDecision(sessionId: string, request: DiscussionExtensionDecisionRequest, signal?: AbortSignal): Promise<DiscussionSessionResponse> { return discussionClient.submitDiscussionExtensionDecision(this.ctx, sessionId, request, signal); }
  public stopDiscussion(sessionId: string, signal?: AbortSignal): Promise<DiscussionSessionResponse> { return discussionClient.stopDiscussion(this.ctx, sessionId, signal); }
  public resumeDiscussionSession(sessionId: string, request: ResumeDiscussionSessionRequest = {}, signal?: AbortSignal): Promise<DiscussionSessionResponse> { return discussionClient.resumeDiscussionSession(this.ctx, sessionId, request, signal); }
  public forkDiscussionSession(sessionId: string, request: ForkDiscussionSessionRequest, signal?: AbortSignal): Promise<DiscussionSessionResponse> { return discussionClient.forkDiscussionSession(this.ctx, sessionId, request, signal); }
  public planDiscussionHandoff(sessionId: string, request: PlanDiscussionHandoffRequest = {}, signal?: AbortSignal): Promise<DiscussionPlanHandoffResponse> { return discussionClient.planDiscussionHandoff(this.ctx, sessionId, request, signal); }
  public createScheduleHandoff(sessionId: string, request: ScheduleDiscussionHandoffRequest = {}, signal?: AbortSignal): Promise<DiscussionScheduleHandoffResponse> { return discussionClient.createScheduleHandoff(this.ctx, sessionId, request, signal); }
  public streamDiscussionPlanHandoff(sessionId: string, request: PlanDiscussionHandoffRequest = {}, onFrame: (frame: DiscussionPlanHandoffStreamFrame) => void, signal?: AbortSignal): Promise<DiscussionPlanHandoffResponse> { return discussionClient.streamDiscussionPlanHandoff(this.ctx, sessionId, request, onFrame, signal); }
  public createDiscussionAdrDraft(sessionId: string, request: CreateDiscussionAdrDraftRequest = {}, signal?: AbortSignal): Promise<DiscussionAdrDraftResponse> { return discussionClient.createDiscussionAdrDraft(this.ctx, sessionId, request, signal); }
  public commitDiscussionAdr(sessionId: string, request: CommitDiscussionAdrRequest, signal?: AbortSignal): Promise<CommitDiscussionAdrResponse> { return discussionClient.commitDiscussionAdr(this.ctx, sessionId, request, signal); }
  public createDiscussionCompaction(sessionId: string, request: CreateDiscussionCompactionRequest = {}, signal?: AbortSignal): Promise<DiscussionSessionResponse> { return discussionClient.createDiscussionCompaction(this.ctx, sessionId, request, signal); }
  public verifyDiscussionCitations(request: VerifyDiscussionCitationsRequest, signal?: AbortSignal): Promise<VerifyDiscussionCitationsResponse> { return discussionClient.verifyDiscussionCitations(this.ctx, request, signal); }
  public readDiscussionSourceSnippet(request: ReadDiscussionSourceSnippetRequest, signal?: AbortSignal): Promise<DiscussionSourceSnippetResponse> { return discussionClient.readDiscussionSourceSnippet(this.ctx, request, signal); }
  public streamDiscussion(sessionId: string, onFrame: (frame: DiscussionStreamFrame) => void, signal?: AbortSignal): Promise<void> { return discussionClient.streamDiscussion(this.ctx, sessionId, onFrame, signal); }
  public getProjectOrganization(projectId: string, signal?: AbortSignal): Promise<ProjectOrganization> { return organizationClient.getProjectOrganization(this.ctx, projectId, signal); }
  public fetchProjectOrganizations(projectId: string, signal?: AbortSignal): Promise<ProjectOrganizationsResponse> { return organizationClient.fetchProjectOrganizations(this.ctx, projectId, signal); }
  public deleteOrganization(organizationId: string, signal?: AbortSignal): Promise<DeleteOrganizationResponse> { return organizationClient.deleteOrganization(this.ctx, organizationId, signal); }
  public deleteOrganizationRecords(organizationIds: readonly string[], workspaceId?: string | null, signal?: AbortSignal): Promise<DeleteOrganizationRecordsResponse> { return organizationClient.deleteOrganizationRecords(this.ctx, organizationIds, workspaceId, signal); }
  public createProjectOrganization(projectId: string, request: CreateNativeOrganizationRequest, signal?: AbortSignal): Promise<CreateNativeOrganizationResponse> { return organizationClient.createProjectOrganization(this.ctx, projectId, request, signal); }
  public getNativeOrganizationLedger(organizationId: string, signal?: AbortSignal): Promise<NativeOrganizationLedger> { return organizationClient.getNativeOrganizationLedger(this.ctx, organizationId, signal); }
  public createNativeTeam(organizationId: string, request: CreateNativeTeamRequest, signal?: AbortSignal): Promise<NativeTeamMutationResponse> { return organizationClient.createNativeTeam(this.ctx, organizationId, request, signal); }
  public mutateNativeTeam(organizationId: string, teamId: string, action: NativeTeamAction, request: AddNativeTeamMemberRequest | RemoveNativeTeamMemberRequest | RetireNativeTeamRequest, signal?: AbortSignal): Promise<NativeTeamMutationResponse> { return organizationClient.mutateNativeTeam(this.ctx, organizationId, teamId, action, request, signal); }
  public listOrganizationMissions(organizationId: string, teamId: string, signal?: AbortSignal): Promise<OrganizationMissionList> { return organizationClient.listOrganizationMissions(this.ctx, organizationId, teamId, signal); }
  public launchOrganizationCollaboration(organizationId: string, request: OrganizationCollabLaunchRequest, signal?: AbortSignal): Promise<OrganizationCollabInspection> { return organizationClient.launchOrganizationCollaboration(this.ctx, organizationId, request, signal); }
  public listOrganizationCollaborations(organizationId: string, limit?: number, signal?: AbortSignal): Promise<OrganizationCollabListResponse> { return organizationClient.listOrganizationCollaborations(this.ctx, organizationId, limit, signal); }
  public inspectOrganizationCollaboration(organizationId: string, collabSessionId: string, signal?: AbortSignal): Promise<OrganizationCollabInspection> { return organizationClient.inspectOrganizationCollaboration(this.ctx, organizationId, collabSessionId, signal); }
  public deleteOrganizationCollaboration(organizationId: string, collabSessionId: string, signal?: AbortSignal): Promise<DeleteOrganizationCollabResponse> { return organizationClient.deleteOrganizationCollaboration(this.ctx, organizationId, collabSessionId, signal); }
  public getOrganizationMission(organizationId: string, teamId: string, missionId: string, signal?: AbortSignal): Promise<OrganizationMission> { return organizationClient.getOrganizationMission(this.ctx, organizationId, teamId, missionId, signal); }
  public sendOrganizationMissionCommand(organizationId: string, teamId: string, command: MissionCommand, signal?: AbortSignal): Promise<OrganizationMissionMutationResponse> { return organizationClient.sendOrganizationMissionCommand(this.ctx, organizationId, teamId, command, signal); }
  public getOrganizationTeamGovernance(organizationId: string, teamId: string, signal?: AbortSignal): Promise<OrganizationTeamGovernance> { return organizationClient.getOrganizationTeamGovernance(this.ctx, organizationId, teamId, signal); }
  public getOrganizationMotion(organizationId: string, teamId: string, motionId: string, signal?: AbortSignal): Promise<OrganizationMotion> { return organizationClient.getOrganizationMotion(this.ctx, organizationId, teamId, motionId, signal); }
  public openOrganizationRecall(organizationId: string, teamId: string, body: OpenRecallBody, signal?: AbortSignal): Promise<OrganizationGovernanceMutationResponse> { return organizationClient.openOrganizationRecall(this.ctx, organizationId, teamId, body, signal); }
  public advanceOrganizationGovernance(organizationId: string, teamId: string, body: GovernanceAdvanceBody, signal?: AbortSignal): Promise<OrganizationGovernanceAdvanceResponse> { return organizationClient.advanceOrganizationGovernance(this.ctx, organizationId, teamId, body, signal); }
  public getOrganizationSuccessorSelection(organizationId: string, teamId: string, selectionId: string, signal?: AbortSignal): Promise<SuccessorSelection> { return organizationClient.getOrganizationSuccessorSelection(this.ctx, organizationId, teamId, selectionId, signal); }
  public resolveOrganizationOwnerDecision(organizationId: string, teamId: string, decisionId: string, body: OwnerDecisionResolveBody, signal?: AbortSignal): Promise<OwnerDecisionResolveResponse> { return organizationClient.resolveOrganizationOwnerDecision(this.ctx, organizationId, teamId, decisionId, body, signal); }
  public getOwnerDecisionInbox(signal?: AbortSignal): Promise<OwnerDecisionInbox> { return organizationClient.getOwnerDecisionInbox(this.ctx, signal); }
  public getProjectSituationBoard(projectId: string, signal?: AbortSignal): Promise<ProjectSituationBoardResponse> { return organizationClient.getProjectSituationBoard(this.ctx, projectId, signal); }
  public getOrchestratorGovernance(organizationId: string, signal?: AbortSignal): Promise<OrchestratorGovernance> { return organizationClient.getOrchestratorGovernance(this.ctx, organizationId, signal); }
  public getOrchestratorMotion(organizationId: string, motionId: string, signal?: AbortSignal): Promise<OrchestratorMotion> { return organizationClient.getOrchestratorMotion(this.ctx, organizationId, motionId, signal); }
  public getOrchestratorSelection(organizationId: string, selectionId: string, signal?: AbortSignal): Promise<OrchestratorSelection> { return organizationClient.getOrchestratorSelection(this.ctx, organizationId, selectionId, signal); }
  public openOrchestratorRecall(organizationId: string, body: OrchestratorRecallOpenBody, signal?: AbortSignal): Promise<OrchestratorRecallOpenResponse> { return organizationClient.openOrchestratorRecall(this.ctx, organizationId, body, signal); }
  public advanceOrchestratorGovernance(organizationId: string, body: GovernanceAdvanceBody, signal?: AbortSignal): Promise<OrchestratorAdvanceResponse> { return organizationClient.advanceOrchestratorGovernance(this.ctx, organizationId, body, signal); }
  public resolveOrchestratorDecision(organizationId: string, decision: Pick<OrchestratorDecision, 'decisionId' | 'allowedResolutions' | 'appointment'>, body: OrchestratorDecisionResolveBody, signal?: AbortSignal): Promise<OrchestratorDecisionResolveResponse> { return organizationClient.resolveOrchestratorDecision(this.ctx, organizationId, decision, body, signal); }
  public listConsoleNotifications(signal?: AbortSignal): Promise<ConsoleNotificationListResponse> { return consoleChatClient.listConsoleNotifications(this.ctx, signal); }
  public publishConsoleNotification(request: PublishConsoleNotificationRequest, signal?: AbortSignal): Promise<ConsoleNotificationItem> { return consoleChatClient.publishConsoleNotification(this.ctx, request, signal); }
  public triageConsoleNotifications(request: TriageConsoleNotificationsRequest, signal?: AbortSignal): Promise<ConsoleNotificationTriageResponse> { return consoleChatClient.triageConsoleNotifications(this.ctx, request, signal); }
  public markConsoleNotificationRead(notificationId: string, signal?: AbortSignal): Promise<ConsoleNotificationMutationResponse> { return consoleChatClient.markConsoleNotificationRead(this.ctx, notificationId, signal); }
  public markAllConsoleNotificationsRead(signal?: AbortSignal): Promise<ConsoleNotificationMutationResponse> { return consoleChatClient.markAllConsoleNotificationsRead(this.ctx, signal); }
  public deleteConsoleNotification(notificationId: string, signal?: AbortSignal): Promise<ConsoleNotificationMutationResponse> { return consoleChatClient.deleteConsoleNotification(this.ctx, notificationId, signal); }
  public clearConsoleNotifications(signal?: AbortSignal): Promise<ConsoleNotificationMutationResponse> { return consoleChatClient.clearConsoleNotifications(this.ctx, signal); }
  public streamConsoleNotifications(onEvent: (event: ConsoleNotificationPubSubEvent) => void, signal?: AbortSignal): Promise<void> { return consoleChatClient.streamConsoleNotifications(this.ctx, onEvent, signal); }
  public listForgeLocations(signal?: AbortSignal): Promise<readonly ForgeLocationEntry[]> { return forgeClient.listForgeLocations(this.ctx, signal); }
  public listForgeWorkspaceScopeSnapshot(locationId: LocationId, expectedRevision: LocationRevision, signal?: AbortSignal): Promise<readonly ForgeWorkspaceEntry[]> { return forgeClient.listForgeWorkspaceScopeSnapshot(this.ctx, locationId, expectedRevision, signal); }
  public listForgeWorkspaces(locationId: LocationId, expectedRevision: LocationRevision, signal?: AbortSignal): Promise<readonly ForgeWorkspaceEntry[]> { return forgeClient.listForgeWorkspaces(this.ctx, locationId, expectedRevision, signal); }
  public listForgeActivities(payload: ForgeActivityListPayload, signal?: AbortSignal): Promise<ForgeActivityListResult> { return forgeClient.listForgeActivities(this.ctx, payload, signal); }
  public listForgeGoals(request: ForgeGoalListRequest, signal?: AbortSignal): Promise<ForgeGoalListResponse> { return forgeClient.listForgeGoals(this.ctx, request, signal); }
  public readForgeDagProgress(request: ForgeDagProgressRequest, signal?: AbortSignal): Promise<ForgeDagProgressResponse> { return forgeClient.readForgeDagProgress(this.ctx, request, signal); }
  public readCurrentDag(scope: ForgeWorkspaceScope, goalId: GoalId, signal?: AbortSignal): Promise<ForgeDagCurrentResult> { return forgeClient.readCurrentDag(this.ctx, scope, goalId, signal); }
  public readForgeWriterLease(request: ForgeWriterLeaseGetRequest, signal?: AbortSignal): Promise<ForgeWriterLeaseGetResult> { return forgeClient.readForgeWriterLease(this.ctx, request, signal); }
  public listProfiles(limit?: number, signal?: AbortSignal): Promise<readonly AgentProfile[]> { return dagRunClient.listProfiles(this.ctx, limit, signal); }
  public getProfile(profileId: ProfileId, signal?: AbortSignal): Promise<AgentProfile> { return dagRunClient.getProfile(this.ctx, profileId, signal); }
  public listWorkspaceScopes(signal?: AbortSignal): Promise<readonly RegisteredWorkspaceScope[]> { return dagRunClient.listWorkspaceScopes(this.ctx, signal); }
  public registerWorkspaceScope(request: RegisterWorkspaceScopeRequest, signal?: AbortSignal): Promise<RegisteredWorkspaceScope> { return dagRunClient.registerWorkspaceScope(this.ctx, request, signal); }
  public launchConsoleDagRun(workspaceId: WorkspaceId, request: ConsoleLaunchDagRunRequest, signal?: AbortSignal): Promise<ConsoleLaunchDagRunResponse> { return dagRunClient.launchConsoleDagRun(this.ctx, workspaceId, request, signal); }
  public launchDagRun(workspaceId: WorkspaceId, request: LaunchDagRunRequest, signal?: AbortSignal): Promise<LaunchDagRunResponse> { return dagRunClient.launchDagRun(this.ctx, workspaceId, request, signal); }
  public pauseDagRun(workspaceId: WorkspaceId, dagRunId: DagRunId, request: PauseDagRunRequest = {}, signal?: AbortSignal): Promise<DagRunDriverControlResponse> { return dagRunClient.pauseDagRun(this.ctx, workspaceId, dagRunId, request, signal); }
  public resumeDagRun(workspaceId: WorkspaceId, dagRunId: DagRunId, request: ResumeDagRunRequest, signal?: AbortSignal): Promise<DagRunDriverControlResponse> { return dagRunClient.resumeDagRun(this.ctx, workspaceId, dagRunId, request, signal); }
  public listDagRuns(workspaceId: WorkspaceId, limit?: number, signal?: AbortSignal): Promise<readonly DagRun[]> { return dagRunClient.listDagRuns(this.ctx, workspaceId, limit, signal); }
  public inspectDagRun(workspaceId: WorkspaceId, dagRunId: DagRunId, signal?: AbortSignal): Promise<DagRunInspection> { return dagRunClient.inspectDagRun(this.ctx, workspaceId, dagRunId, signal); }
  public getDagRunUsage(workspaceId: WorkspaceId, dagRunId: DagRunId, signal?: AbortSignal): Promise<DagRunUsage> { return dagRunClient.getDagRunUsage(this.ctx, workspaceId, dagRunId, signal); }
  public getDagRunConvergence(workspaceId: WorkspaceId, dagRunId: DagRunId, signal?: AbortSignal): Promise<ConsoleDagRunConvergenceResponse> { return dagRunClient.getDagRunConvergence(this.ctx, workspaceId, dagRunId, signal); }
  public getSystemHealth(projectId?: string | null, signal?: AbortSignal): Promise<ConsoleSystemHealthResponse> { return brokerAndCliClient.getSystemHealth(this.ctx, projectId, signal); }
  public runDoctorPlaybook(request: ConsoleDoctorActionRequest, signal?: AbortSignal): Promise<ConsoleDoctorReceiptResponse> { return brokerAndCliClient.runDoctorPlaybook(this.ctx, request, signal); }
  public evaluateAutopilotPreflightCoverage(request: AutopilotPreflightCoverageRequest, signal?: AbortSignal): Promise<AutopilotPreflightCoverageResponse> { return brokerAndCliClient.evaluateAutopilotPreflightCoverage(this.ctx, request, signal); }
  public listPendingMemoryAdmissions(signal?: AbortSignal): Promise<PendingMemoryAdmissionsResponse> { return brokerAndCliClient.listPendingMemoryAdmissions(this.ctx, signal); }
  public decideMemoryAdmission(decisionId: string, request: DecideDeferredMemoryRequest, signal?: AbortSignal): Promise<DagMemoryAdmissionReceipt> { return brokerAndCliClient.decideMemoryAdmission(this.ctx, decisionId, request, signal); }
  public listMcpRegistry(optionsOrSignal?: ListMcpRegistryOptions | AbortSignal): Promise<ConsoleMcpRegistryResponse> { return brokerAndCliClient.listMcpRegistry(this.ctx, optionsOrSignal); }
  public probeMcpRegistryServer(serverId: string, workspaceId?: string | null, signal?: AbortSignal): Promise<ConsoleMcpRegistryProbeResponse> { return brokerAndCliClient.probeMcpRegistryServer(this.ctx, serverId, workspaceId, signal); }
  public syncMcpRegistryServerPins(serverId: string, signal?: AbortSignal): Promise<ConsoleMcpRegistryResponse> { return brokerAndCliClient.syncMcpRegistryServerPins(this.ctx, serverId, signal); }
  public discoverMcpCandidates(workspaceId?: string | null, signal?: AbortSignal): Promise<DiscoveredMcpCandidatesResponse> { return brokerAndCliClient.discoverMcpCandidates(this.ctx, workspaceId, signal); }
  public upsertMcpRegistryServer(request: UpsertMcpRegistryServerRequest, signal?: AbortSignal): Promise<ConsoleMcpRegistryResponse> { return brokerAndCliClient.upsertMcpRegistryServer(this.ctx, request, signal); }
  public deleteMcpRegistryServer(serverId: string, signal?: AbortSignal): Promise<ConsoleMcpRegistryResponse> { return brokerAndCliClient.deleteMcpRegistryServer(this.ctx, serverId, signal); }
  public resolveMcpRoleMount(request: ResolveMcpRoleMountRequest, signal?: AbortSignal): Promise<ResolveMcpRoleMountResponse> { return brokerAndCliClient.resolveMcpRoleMount(this.ctx, request, signal); }
  public fetchMcpCliSyncStatus(workspaceId?: string | null, signal?: AbortSignal): Promise<McpCliSyncOverviewResponse> { return brokerAndCliClient.fetchMcpCliSyncStatus(this.ctx, workspaceId, signal); }
  public syncMcpServerCliTargets(serverId: string, request: SyncMcpServerCliTargetsRequest, signal?: AbortSignal): Promise<McpCliSyncOverviewResponse> { return brokerAndCliClient.syncMcpServerCliTargets(this.ctx, serverId, request, signal); }
  public preflightMcpRegistry(request?: PreflightMcpRegistryRequest, signal?: AbortSignal): Promise<McpRegistryPreflightResponse> { return brokerAndCliClient.preflightMcpRegistry(this.ctx, request, signal); }
  public getEdgeDispatchedPromptReceipt(workspaceId: WorkspaceId, dagRunId: DagRunId, eventSeq: number, signal?: AbortSignal): Promise<EdgeDispatchedPromptReceipt> { return dagRunClient.getEdgeDispatchedPromptReceipt(this.ctx, workspaceId, dagRunId, eventSeq, signal); }
  public listDagRunEvents(workspaceId: WorkspaceId, dagRunId: DagRunId, params: { readonly afterSeq?: number; readonly limit?: number } = {}, signal?: AbortSignal): Promise<DagRunEventsPage> { return dagRunClient.listDagRunEvents(this.ctx, workspaceId, dagRunId, params, signal); }
  public postDagRunEvent(workspaceId: WorkspaceId, dagRunId: DagRunId, request: PostDagRunEventRequest, signal?: AbortSignal): Promise<PostDagRunEventResponse> { return dagRunClient.postDagRunEvent(this.ctx, workspaceId, dagRunId, request, signal); }
  public convergeDagRun(workspaceId: WorkspaceId, dagRunId: DagRunId, request: {
      readonly requestId: string;
      readonly convergedCommitOid: string;
      readonly convergedTreeBlake3Hex: string;
      readonly convergedDiffDigestHex: string;
      readonly targetState: 'CANDIDATE_READY' | 'SETTLED' | null;
      readonly stageCandidateOnly: boolean;
    }, signal?: AbortSignal): Promise<ConvergeDagRunResponse> { return dagRunClient.convergeDagRun(this.ctx, workspaceId, dagRunId, request, signal); }
  public settleDagRun(workspaceId: WorkspaceId, dagRunId: DagRunId, requestId: string, signal?: AbortSignal): Promise<ConvergeDagRunResponse> { return dagRunClient.settleDagRun(this.ctx, workspaceId, dagRunId, requestId, signal); }
  public abortDagRun(workspaceId: WorkspaceId, dagRunId: DagRunId, signal?: AbortSignal): Promise<DagRun> { return dagRunClient.abortDagRun(this.ctx, workspaceId, dagRunId, signal); }
  public deleteDagRun(workspaceId: WorkspaceId, dagRunId: DagRunId, signal?: AbortSignal): Promise<DeleteDagRunResponse> { return dagRunClient.deleteDagRun(this.ctx, workspaceId, dagRunId, signal); }
  public fetchDagRunOverview(workspaceId: WorkspaceId, dagRunId: DagRunId, scope: {
      readonly workspaceRevision: number;
      readonly locationId: LocationId;
      readonly expectedRevision: number;
      readonly relativeRoot: string;
      readonly runState?: DagRun['state'];
      readonly settledOnly?: boolean;
    }, signal?: AbortSignal): Promise<MixedDagRunOverviewResponse> { return dagRunClient.fetchDagRunOverview(this.ctx, workspaceId, dagRunId, scope, signal); }
  public fetchWorkspaceSkills(workspaceId?: WorkspaceId, signal?: AbortSignal): Promise<WorkspaceSkillsResponse> { return dagRunClient.fetchWorkspaceSkills(this.ctx, workspaceId, signal); }
  public streamWorkspaceEvents(workspaceId: WorkspaceId, options: { readonly lastEventId?: string; readonly sessionId?: string } = {}, signal?: AbortSignal): AsyncGenerator<OrchestrationSseMessage> { return dagRunClient.streamWorkspaceEvents(this.ctx, workspaceId, options, signal); }
  public streamSnapshotOutput(workspaceId: WorkspaceId, snapshotId: SnapshotId, filter: ExecutionSnapshotFilterParams, signal?: AbortSignal): AsyncGenerator<OutputStreamFrame> { return dagRunClient.streamSnapshotOutput(this.ctx, workspaceId, snapshotId, filter, signal); }
  public purgeExecutionSnapshots(workspaceId: WorkspaceId, request: PurgeExecutionSnapshotsRequest, signal?: AbortSignal): Promise<PurgeExecutionSnapshotsResponse> { return dagRunClient.purgeExecutionSnapshots(this.ctx, workspaceId, request, signal); }

  private async performFetch(
    url: string,
    init: RequestInit,
    signal?: AbortSignal,
  ): Promise<Response> {
    const requestInit: RequestInit = signal !== undefined ? { ...init, signal } : init;
    try {
      return await this.fetchFn(url, requestInit);
    } catch (error: unknown) {
      if (isAbortError(error, signal)) {
        throw error;
      }
      const message = error instanceof Error ? error.message : 'Network connection failed';
      throw new GatewayOfflineError(url, message);
    }
  }
  private async requestJson(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    authMode: GatewayAuthMode,
    body: unknown,
    signal?: AbortSignal,
  ): Promise<unknown> {
    const hasBody = body !== undefined;
    const headers = buildGatewayHeaders(authMode, this.getAuthFn(), hasBody);
    let response: AxiosResponse<string>;
    try {
      response = await this.axiosInstance.request<string>({
        method,
        url: path,
        headers: new AxiosHeaders(headers),
        ...(hasBody ? { data: JSON.stringify(body) } : {}),
        ...(signal !== undefined ? { signal } : {}),
      });
    } catch (error: unknown) {
      if (isAbortError(error, signal)) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          throw error;
        }
        throw new DOMException('Aborted', 'AbortError');
      }
      throw error;
    }
    const text = response.data;
    if (response.status < 200 || response.status >= 300) {
      throw extractGatewayError(response.status, text);
    }
    return parseJsonText(text, `${method} ${path}`);
  }
}
