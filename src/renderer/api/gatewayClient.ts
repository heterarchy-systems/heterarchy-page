/**
 * Typed HTTP + SSE client for `heterarchy-gateway` (default `http://127.0.0.1:7979`).
 *
 * Enforces explicit `AbortSignal` ownership, separate Forge vs Orchestration
 * authorization headers on `/mixed/*` routes, and strict `unknown` boundary decoding.
 */

import { AxiosHeaders, type AxiosInstance, type AxiosResponse } from 'axios';
import { parseJsonText, WireDecodeError } from '../../shared/decode';
import { decodeScopeReadback, type ScopeReadback } from './projectScopeReadback';
import {
  fetchDagRunConvergence,
  fetchEdgeDispatchedPromptReceipt,
} from './dagConvergenceClient';
import {
  createConsoleSchedule,
  deleteConsoleSkillPackage,
  fetchConsoleMcpConnections,
  fetchConsoleSchedules,
  fetchConsoleSkillPackages,
  toggleConsoleSchedule,
  upsertConsoleMcpConnection,
  upsertConsoleSkillPackage,
  type ConsoleCatalogRequestJsonFn,
} from './consoleCatalogClient';
import {
  applyConsoleTeamPreset,
  deleteConsoleTeamPreset,
  fetchConsoleTeamPresets,
  upsertConsoleTeamPreset,
} from './teamPresetClient';
import type {
  ApplyTeamPresetRequest,
  ApplyTeamPresetResponse,
  TeamPresetsResponse,
  UpsertTeamPresetRequest,
} from './teamPresetTypes';
import {
  deleteMcpRegistryServer,
  fetchConsoleSystemHealth,
  fetchDiscoveredMcpCandidates,
  fetchMcpRegistry,
  fetchPendingMemoryAdmissions,
  postAutopilotPreflightCoverage,
  postConsoleDoctorRun,
  postDecideMemoryAdmission,
  postResolveMcpRoleMount,
  probeMcpRegistryServer,
  putMcpRegistryServer,
  type ListMcpRegistryOptions,
  type Wave2RequestJsonFn,
} from './wave2ConsoleClient';
import { scopedEvents, scopedInspection, scopedRunList } from './dagRunScope';
import { decodeDagRunUsage } from './dagRunUsage';
import type { DagRunUsage } from './dagRunUsage';
import { CanonicalRpcMethod } from '../../shared/executionContracts';
import {
  createRequestId,
  type DagRunId,
  type DagRunMemberId,
  type GoalId,
  type LocationId,
  type LocationRevision,
  type ProfileId,
  type ProfileRevision,
  type SnapshotId,
  type WorkspaceId,
} from '../../shared/ids';
import {
  decodeAddDagRunMemberResponse,
  decodeAgentProfileById,
  decodeAgentProfileList,
  decodeBatchDeleteConsoleProjectsResponse,
  decodeBrokerSettingsResponse,
  decodeCliSettingsResponse,
  decodeCliQuotasResponse,
  decodeConsoleChatDeleteResponse,
  decodeConsoleChatResponse,
  decodeConsoleChatStreamFrame,
  decodeConsoleItemMetaListResponse,
  decodeConsoleNotificationItem,
  decodeConsoleNotificationListResponse,
  decodeConsoleNotificationMutationResponse,
  decodeConsoleNotificationStreamFrame,
  decodeConsoleNotificationTriageResponse,
  decodeConsoleProjectsResponse,
  decodeCommitDiscussionAdrResponse,
  decodeCreateProfileResponse,
  decodeDiscussionAdrDraftResponse,
  decodeDiscussionDeleteResponse,
  decodeDiscussionHarnessTemplate,
  decodeDiscussionListResponse,
  decodeDiscussionPersonaDeleteResponse,
  decodeDiscussionPersonaItem,
  decodeDiscussionPersonaListResponse,
  decodeModeratorSystemPromptDeleteResponse,
  decodeModeratorSystemPromptItem,
  decodeModeratorSystemPromptListResponse,
  decodeDiscussionPlanHandoffResponse,
  decodeDiscussionPlanHandoffStreamFrame,
  decodeDiscussionSessionResponse,
  decodeDiscussionSourceSnippetResponse,
  decodeDiscussionStreamFrame,
  decodeEnsureConsoleProjectScopeResponse,
  decodeVerifyDiscussionCitationsResponse,
  decodeOAuthMcpStatusResponse,
  decodeRetireProfileResponse,
  decodeUpdateProfileConfigResponse,
  decodeConvergeDagRunResponse,
  decodeDaemonLogsResponse,
  decodeForgeActivityListEnvelope,
  decodeForgeCreateDagRunResponse,
  decodeForgeDagProgressResponse,
  decodeForgeDagCurrentEnvelope,
  decodeForgeDagSettleEnvelope,
  decodeForgeGoalListResponse,
  decodeForgeLocationList,
  decodeForgeWorkspaceList,
  decodeForgeWriterLeaseGetEnvelope,
  decodeHealthzResponse,
  decodeLaunchDagRunResponse,
  decodeMixedDagRunOverviewResponse,
  decodeOrchestrationSseFrame,
  decodeOutputStreamFrame,
  decodePostDagRunEventResponse,
  decodeRegisteredWorkspaceScope,
  decodeDagRunDispatchReceipt,
  decodeDagRunDriverControlResponse,
  decodeDagRunEventsPage,
  decodeDagRunInspection,
  decodeDagRunList,
  decodeDagRunModelSwitchResponse,
  decodeDagRun,
  decodeWorkspaceScopeList,
  decodeWorkspaceSkillsResponse,
} from './decoders';
import { decodeConsoleLaunchDagRunResponse } from './consoleDagRunLaunchDecoders';
import { decodeOwnerDecisionInbox } from './ownerDecisionInboxDecoders';
import type { OwnerDecisionInbox } from './ownerDecisionInboxTypes';
import { decodeProjectSituationBoardResponse } from './situationBoardDecoders';
import type { ProjectSituationBoardResponse } from './situationBoardTypes';
import {
  decodeCreateNativeOrganizationResponse,
  decodeNativeOrganizationLedger,
  decodeNativeTeamMutationResponse,
  decodeProjectOrganization,
} from './nativeOrganizationDecoders';
import { buildUpdateProfileConfigWireBody } from './profileDecoders';
import {
  assertExpectedTeamRevision,
  assertNativeTeamCreateBody,
  buildCreateNativeTeamWireBody,
  buildMutateNativeTeamWireBody,
  organizationLedgerPath,
  organizationTeamActionPath,
  organizationTeamsPath,
  projectOrganizationPath,
  type NativeTeamAction,
} from './nativeOrganizationWire';
import type {
  AddNativeTeamMemberRequest,
  CreateNativeOrganizationRequest,
  CreateNativeOrganizationResponse,
  CreateNativeTeamRequest,
  NativeOrganizationLedger,
  NativeTeamMutationResponse,
  ProjectOrganization,
  RemoveNativeTeamMemberRequest,
  RetireNativeTeamRequest,
} from './nativeOrganizationTypes';
import { decodeOrganizationMissionDetail, decodeOrganizationMissionList, decodeOrganizationMissionMutation } from './organizationMissionDecoders';
import { fetchOrganizationCollaborationDetail, fetchOrganizationCollaborations, postOrganizationCollaborationLaunch } from './organizationCollabCommands';
import type { OrganizationCollabInspection, OrganizationCollabLaunchRequest, OrganizationCollabListResponse } from './organizationCollabTypes';
import type { MissionCommand, OrganizationMission, OrganizationMissionList, OrganizationMissionMutationResponse } from './organizationMissionTypes';
import { missionCommandRequest, organizationMissionPath, organizationMissionsPath } from './organizationMissionWire';
import { decodeOrganizationGovernanceAdvance, decodeOrganizationGovernanceMutation, decodeOrganizationMotionDetail, decodeOrganizationTeamGovernance } from './organizationGovernanceDecoders';
import type { GovernanceAdvanceBody, OpenRecallBody, OrganizationGovernanceAdvanceResponse, OrganizationGovernanceMutationResponse, OrganizationMotion, OrganizationTeamGovernance } from './organizationGovernanceTypes';
import { governanceAdvancePath, openRecallRequest, organizationGovernancePath, organizationMotionPath, ownerDecisionResolvePath, successorSelectionPath } from './organizationGovernanceWire';
import { decodeOrganizationSuccessorSelection, decodeOwnerDecisionResolve } from './organizationSuccessionDecoders';
import type { OwnerDecisionResolveBody, OwnerDecisionResolveResponse, SuccessorSelection } from './organizationSuccessionTypes';
import {
  decodeOrchestratorAdvance,
  decodeOrchestratorDecisionResolve,
  decodeOrchestratorGovernance,
  decodeOrchestratorMotionDetail,
  decodeOrchestratorRecallOpen,
  decodeOrchestratorSelectionDetail,
} from './orchestratorGovernanceDecoders';
import type {
  OrchestratorAdvanceResponse,
  OrchestratorDecision,
  OrchestratorDecisionResolveBody,
  OrchestratorDecisionResolveResponse,
  OrchestratorGovernance,
  OrchestratorMotion,
  OrchestratorRecallOpenBody,
  OrchestratorRecallOpenResponse,
  OrchestratorSelection,
} from './orchestratorGovernanceTypes';
import {
  orchestratorAdvancePath,
  orchestratorDecisionResolveRequest,
  orchestratorGovernancePath,
  orchestratorMotionPath,
  orchestratorRecallOpenRequest,
  orchestratorSelectionPath,
} from './orchestratorGovernanceWire';
import { readSseFrames } from './sseParser';
import {
  decodeDiscussionScheduleHandoffResponse,
  decodeSchedulesResponse,
} from './scheduledDecoders';
import { buildUpdateScheduleWireBody } from './scheduledWireHelpers';
import {
  buildCreateDiscussionWireBody,
  buildDiscussionInterventionWireBody,
  buildForkDiscussionWireBody,
  buildResumeDiscussionWireBody,
  buildUpsertModeratorSystemPromptWireBody,
} from './discussionGatewayHelpers';
import {
  decodePurgeExecutionSnapshotsResponse,
  type PurgeExecutionSnapshotsRequest,
  type PurgeExecutionSnapshotsResponse,
} from './snapshotOutputHelpers';
import { decodeConsoleMediaUploadResponse } from './mediaClientHelpers';
import { buildGatewayHeaders, createGatewayAxiosInstance, type GatewayAuthMode } from './gatewayTransport';
import {
  decodeModelCatalogResponse,
  type ModelCatalogConfig,
} from '../config/modelCatalogDecode';
import {
  buildPublishNotificationWireBody,
  toWireNotificationCategory,
} from './notificationTypes';
import type {
  AgentProfile,
  AddDagRunMemberRequest,
  BatchDeleteConsoleProjectsResponse,
  BrokerSettingsRequest,
  BrokerSettingsResponse,
  CliSettingsResponse,
  CliQuotasResponse,
  CliToolKey,
  CommitDiscussionAdrRequest,
  ConsoleDagRunConvergenceResponse,
  EdgeDispatchedPromptReceipt,
  CommitDiscussionAdrResponse,
  ConsoleChatDeleteResponse,
  ConsoleChatLiveEvent,
  ConsoleChatRequest,
  ConsoleChatResponse,
  ConsoleItemMetaListResponse,
  ConsoleLaunchDagRunRequest,
  ConsoleLaunchDagRunResponse,
  ConsoleMediaUploadItemRequest,
  ConsoleMediaUploadResponse,
  ConsoleNotificationItem,
  ConsoleNotificationListResponse,
  ConsoleNotificationMutationResponse,
  ConsoleNotificationPubSubEvent,
  ConsoleNotificationTriageResponse,
  TriageConsoleNotificationsRequest,
  ConsoleProjectItem,
  ConsoleProjectsResponse,
  CreateDiscussionAdrDraftRequest,
  CreateDiscussionCompactionRequest,
  CreateDiscussionSessionRequest,
  PublishConsoleNotificationRequest,
  UpsertConsoleItemMetaRequest,
  UpsertConsoleProjectRequest,
  CreateProfileRequest,
  CreateProfileResponse,
  DispatchDagRunTurnRequest,
  OAuthMcpStatusResponse,
  RetireProfileResponse,
  ConvergeDagRunResponse,
  CreateScheduleRequest,
  DiscussionScheduleHandoffResponse,
  ScheduleApprovalDecision,
  ScheduleDiscussionHandoffRequest,
  ScheduleOccurrenceResolution,
  UpdateScheduleRequest,
  DaemonLogsResponse,
  DiscussionAdrDraftResponse,
  DiscussionDeleteResponse,
  DiscussionExtensionDecisionRequest,
  DiscussionHarnessTemplate,
  DiscussionListResponse,
  DiscussionPersonaDeleteResponse,
  DiscussionPersonaItem,
  DiscussionPersonaListResponse,
  DiscussionPlanHandoffResponse,
  DiscussionPlanHandoffStreamFrame,
  DiscussionSessionResponse,
  DiscussionSourceSnippetResponse,
  DiscussionStreamFrame,
  EnsureConsoleProjectScopeResponse,
  ForkDiscussionSessionRequest,
  ModeratorSystemPromptDeleteResponse,
  ModeratorSystemPromptItem,
  ModeratorSystemPromptListResponse,
  PlanDiscussionHandoffRequest,
  ReadDiscussionSourceSnippetRequest,
  ResumeDiscussionSessionRequest,
  SubmitDiscussionInterventionOptions,
  UpsertDiscussionPersonaRequest,
  UpsertModeratorSystemPromptRequest,
  VerifyDiscussionCitationsRequest,
  VerifyDiscussionCitationsResponse,
  ExecutionSnapshotFilterParams,
  ForgeActivityListPayload,
  ForgeActivityListResult,
  ForgeDagProgressRequest,
  ForgeDagProgressResponse,
  ForgeCreateDagRunRequest,
  ForgeCreateDagRunResponse,
  ForgeDagCurrentResult,
  ForgeDagSettleRequestPayload,
  ForgeDagSettleResult,
  ForgeDashboardScope,
  ForgeGoalListRequest,
  ForgeGoalListResponse,
  ForgeLocationEntry,
  ForgeWorkspaceEntry,
  ForgeWorkspaceScope,
  ForgeDispatchDagRunTurnRequest,
  ForgeWriterLeaseGetRequest,
  ForgeWriterLeaseGetResult,
  HealthzResponse,
  LaunchDagRunRequest,
  LaunchDagRunResponse,
  McpConnectionsResponse,
  MixedDagRunOverviewResponse,
  OrchestrationSseMessage,
  OutputStreamFrame,
  PauseDagRunRequest,
  PostDagRunEventRequest,
  PostDagRunEventResponse,
  RegisterWorkspaceScopeRequest,
  RegisteredWorkspaceScope,
  ResumeDagRunRequest,
  SchedulesResponse,
  SkillPackagesResponse,
  DagRun,
  DagRunDispatchTurnResponse,
  DagRunDriverControlResponse,
  DagRunEventsPage,
  DagRunInspection,
  DagRunMember,
  DagRunModelSwitchResponse,
  SwitchDagRunMemberModelRequest,
  UpdateDiscussionSessionRequest,
  UpdateProfileConfigRequest,
  UpdateProfileConfigResponse,
  UpsertMcpConnectionRequest,
  UpsertSkillPackageRequest,
  WorkspaceSkillsResponse,
} from './types';
import type {
  AutopilotPreflightCoverageRequest,
  AutopilotPreflightCoverageResponse,
  ConsoleDoctorActionRequest,
  ConsoleDoctorReceiptResponse,
  ConsoleMcpRegistryProbeResponse,
  ConsoleMcpRegistryResponse,
  ConsoleSystemHealthResponse,
  DagMemoryAdmissionReceipt,
  DecideDeferredMemoryRequest,
  DiscoveredMcpCandidatesResponse,
  PendingMemoryAdmissionsResponse,
  ResolveMcpRoleMountRequest,
  ResolveMcpRoleMountResponse,
  UpsertMcpRegistryServerRequest,
} from './wave2ConsoleTypes';

import {
  buildUpdateRuntimeSettingsWireBody,
  decodeConsoleRuntimeSettingsResponse,
  type ConsoleRuntimeSettingsResponse,
  type UpdateConsoleRuntimeSettingsRequest,
} from './runtimeSettingsHelpers';
import {
  DEFAULT_GATEWAY_BASE_URL,
  extractGatewayError,
  GATEWAY_DEV_PROXY_PREFIX,
  GatewayHttpError,
  GatewayOfflineError,
  isAbortError,
  normalizeBaseUrl,
  resolveBrowserGatewayClientOptions,
  resolveDesktopGatewayClientSwap,
  type GatewayAuthConfig,
  type GatewayClientOptions,
} from './gatewayErrors';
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
  private readonly wave2Req: Wave2RequestJsonFn = (m, p, a, b, s) => this.requestJson(m, p, a, b, s);
  private readonly catalogReq: ConsoleCatalogRequestJsonFn = (m, p, a, b, s) => this.requestJson(m, p, a, b, s);

  public constructor(options: GatewayClientOptions = {}) {
    this.baseUrl = normalizeBaseUrl(options.baseUrl);
    this.displayUrl =
      options.displayUrl !== undefined ? normalizeBaseUrl(options.displayUrl) : this.baseUrl;
    this.fetchFn = options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
    this.getAuthFn = options.getAuth ?? (() => ({}));

    this.axiosInstance = createGatewayAxiosInstance(
      this.baseUrl,
      (url, init, signal) => this.performFetch(url, init, signal),
    );
  }

  // --- Diagnostics & Health ---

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

  public fetchMcpConnections(signal?: AbortSignal): Promise<McpConnectionsResponse> {
    return fetchConsoleMcpConnections(this.catalogReq, signal);
  }
  public upsertMcpConnection(request: UpsertMcpConnectionRequest, signal?: AbortSignal): Promise<McpConnectionsResponse> {
    return upsertConsoleMcpConnection(this.catalogReq, request, signal);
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


  // --- Console Chat ---

  private buildConsoleChatWireBody(request: ConsoleChatRequest): Record<string, unknown> {
    const approvalMode = request.approval_mode ?? request.approvalMode;
    return {
      thread_id: request.threadId,
      workspace_id: request.workspaceId,
      workspace_name: request.workspaceName,
      ...(request.workspacePath !== undefined && request.workspacePath !== null
        ? { workspace_path: request.workspacePath }
        : {}),
      message: request.message,
      model_id: request.modelId,
      provider: request.provider,
      effect: request.effect,
      fast_mode: request.fastMode,
      ...(request.enableWebSearch !== undefined
        ? { enable_web_search: request.enableWebSearch }
        : {}),
      attached_skills: request.attachedSkills,
      ...(request.imagePaths !== undefined && request.imagePaths.length > 0
        ? { image_paths: request.imagePaths }
        : {}),
      ...(approvalMode !== undefined ? { approval_mode: approvalMode } : {}),
    };
  }

  public async uploadConsoleMedia(
    images: readonly ConsoleMediaUploadItemRequest[],
    signal?: AbortSignal,
  ): Promise<ConsoleMediaUploadResponse> {
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/media',
      'none',
      { images },
      signal,
    );
    return decodeConsoleMediaUploadResponse(raw, this.baseUrl);
  }

  public async sendConsoleChat(
    request: ConsoleChatRequest,
    signal?: AbortSignal,
  ): Promise<ConsoleChatResponse> {
    const wireBody = this.buildConsoleChatWireBody(request);
    const raw = await this.requestJson('POST', '/diagnostics/console/chat', 'none', wireBody, signal);
    return decodeConsoleChatResponse(raw);
  }

  public async sendConsoleChatStream(
    request: ConsoleChatRequest,
    onLiveEvent?: (event: ConsoleChatLiveEvent) => void,
    signal?: AbortSignal,
  ): Promise<ConsoleChatResponse> {
    const wireBody = this.buildConsoleChatWireBody(request);
    const url = `${this.baseUrl}/diagnostics/console/chat/stream`;
    const response = await this.performFetch(
      url,
      {
        method: 'POST',
        headers: {
          Accept: 'text/event-stream',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(wireBody),
      },
      signal,
    );
    if (response.status === 404 || response.status === 405) {
      return this.sendConsoleChat(request, signal);
    }
    if (!response.ok) {
      const errorText = await response.text();
      throw extractGatewayError(response.status, errorText);
    }
    if (response.body === null) {
      throw new GatewayHttpError(response.status, 'EMPTY_STREAM', 'SSE response body was null');
    }
    let finalResponse: ConsoleChatResponse | null = null;
    for await (const rawFrame of readSseFrames(response.body, signal)) {
      const decoded = decodeConsoleChatStreamFrame(rawFrame);
      if (decoded === null) {
        continue;
      }
      if (decoded.kind === 'cli_event') {
        onLiveEvent?.(decoded.event);
      } else if (decoded.kind === 'final') {
        finalResponse = decoded.response;
      }
    }
    if (signal?.aborted === true) {
      throw new DOMException('The operation was aborted.', 'AbortError');
    }
    if (finalResponse === null) {
      throw new GatewayHttpError(
        502,
        'STREAM_ENDED_WITHOUT_FINAL',
        'Console chat SSE stream closed without emitting a final response',
      );
    }
    return finalResponse;
  }

  public async getConsoleChat(
    threadId: string,
    signal?: AbortSignal,
  ): Promise<ConsoleChatResponse> {
    const raw = await this.requestJson(
      'GET',
      `/diagnostics/console/chat/${encodeURIComponent(threadId)}`,
      'none',
      undefined,
      signal,
    );
    return decodeConsoleChatResponse(raw);
  }

  public async deleteConsoleChatThread(
    threadId: string,
    signal?: AbortSignal,
  ): Promise<ConsoleChatDeleteResponse> {
    const raw = await this.requestJson(
      'DELETE',
      `/diagnostics/console/chat/${encodeURIComponent(threadId)}`,
      'none',
      undefined,
      signal,
    );
    return decodeConsoleChatDeleteResponse(raw);
  }

  public async fetchConsoleItemMetadata(
    signal?: AbortSignal,
  ): Promise<ConsoleItemMetaListResponse> {
    const raw = await this.requestJson(
      'GET',
      '/diagnostics/console/item-metadata',
      'none',
      undefined,
      signal,
    );
    return decodeConsoleItemMetaListResponse(raw);
  }

  public async upsertConsoleItemMetadata(
    request: UpsertConsoleItemMetaRequest,
    signal?: AbortSignal,
  ): Promise<ConsoleItemMetaListResponse> {
    const wireBody: Record<string, unknown> = {
      item_kind: request.itemKind,
      item_id: request.itemId,
      ...(request.workspaceId !== undefined ? { workspace_id: request.workspaceId } : {}),
      ...(request.customTitle !== undefined ? { custom_title: request.customTitle } : {}),
      ...(request.isFavorite !== undefined ? { is_favorite: request.isFavorite } : {}),
      ...(request.isDeleted !== undefined ? { is_deleted: request.isDeleted } : {}),
      ...(request.parent_item_id !== undefined ? { parent_item_id: request.parent_item_id } : {}),
      ...(request.execution_mode !== undefined ? { execution_mode: request.execution_mode } : {}),
    };
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/item-metadata',
      'none',
      wireBody,
      signal,
    );
    return decodeConsoleItemMetaListResponse(raw);
  }

  public async fetchConsoleProjects(signal?: AbortSignal): Promise<ConsoleProjectsResponse> {
    const raw = await this.requestJson(
      'GET',
      '/diagnostics/console/projects',
      'none',
      undefined,
      signal,
    );
    return decodeConsoleProjectsResponse(raw);
  }

  public async upsertConsoleProject(
    request: UpsertConsoleProjectRequest,
    signal?: AbortSignal,
  ): Promise<ConsoleProjectsResponse> {
    const wireBody: Record<string, unknown> = {
      ...(request.projectId !== undefined ? { project_id: request.projectId } : {}),
      display_name: request.displayName,
      host_path: request.hostPath,
    };
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/projects',
      'none',
      wireBody,
      signal,
    );
    return decodeConsoleProjectsResponse(raw);
  }

  public async deleteConsoleProject(
    projectId: string,
    signal?: AbortSignal,
  ): Promise<ConsoleProjectsResponse> {
    const raw = await this.requestJson(
      'DELETE',
      `/diagnostics/console/projects/${encodeURIComponent(projectId)}`,
      'none',
      undefined,
      signal,
    );
    return decodeConsoleProjectsResponse(raw);
  }

  public async batchDeleteConsoleProjects(
    projectIds: readonly string[],
    signal?: AbortSignal,
    expected?: ConsoleProjectItem,
  ): Promise<BatchDeleteConsoleProjectsResponse> {
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/projects/batch-delete',
      'none',
      {
        project_ids: projectIds,
        ...(expected === undefined ? {} : {
          expected_project: {
            project_id: expected.projectId,
            workspace_id: expected.workspaceId,
            display_name: expected.displayName,
            host_path: expected.hostPath,
          },
        }),
      },
      signal,
    );
    return decodeBatchDeleteConsoleProjectsResponse(raw);
  }

  public async readProjectScopeAttempt(project: ConsoleProjectItem, signal: AbortSignal): Promise<ScopeReadback | null> {
    const query = new URLSearchParams({ project_id: project.projectId, limit: '1' });
    const raw = await this.requestJson(
      'GET', `/diagnostics/console/projects/scope-intents?${query.toString()}`, 'orchestration', undefined, signal,
    );
    return decodeScopeReadback(raw, project);
  }

  public async ensureConsoleProjectScope(
    projectId: string,
    signal?: AbortSignal,
  ): Promise<EnsureConsoleProjectScopeResponse> {
    const raw = await this.requestJson(
      'POST',
      `/diagnostics/console/projects/${encodeURIComponent(projectId)}/ensure-scope`,
      'none',
      undefined,
      signal,
    );
    const scope = decodeEnsureConsoleProjectScopeResponse(raw);
    if (scope.projectId !== projectId) throw new WireDecodeError('projectScope.projectId', 'unexpected project');
    return scope;
  }

  // --- Agent Profile mutations ---

  public async createProfile(
    request: CreateProfileRequest,
    signal?: AbortSignal,
  ): Promise<CreateProfileResponse> {
    const body = {
      requestId: createRequestId(),
      stableName: request.stableName,
      displayName: request.displayName,
      preferredModel: request.preferredModel,
      preferredReasoning: request.preferredReasoning,
      baseCapabilities: request.baseCapabilities,
      executionPreference: request.executionPreference ?? null,
      personaSkillId: request.personaSkillId ?? null,
    };
    const raw = await this.requestJson(
      'POST',
      '/orchestrations/profiles',
      'orchestration',
      body,
      signal,
    );
    return decodeCreateProfileResponse(raw);
  }

  public async retireProfile(
    profileId: ProfileId,
    expectedRevision: ProfileRevision,
    signal?: AbortSignal,
  ): Promise<RetireProfileResponse> {
    const body = { requestId: createRequestId(), expectedRevision };
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/profiles/${profileId}/retire`,
      'orchestration',
      body,
      signal,
    );
    return decodeRetireProfileResponse(raw);
  }

  public async updateAgentProfile(
    profileId: ProfileId,
    request: UpdateProfileConfigRequest,
    signal?: AbortSignal,
  ): Promise<UpdateProfileConfigResponse> {
    const body = buildUpdateProfileConfigWireBody(createRequestId(), request);
    const raw = await this.requestJson('PUT', `/orchestrations/profiles/${profileId}/configuration`, 'orchestration', body, signal);
    return decodeUpdateProfileConfigResponse(raw);
  }

  // --- Heterarchy Broker settings + OAuth/MCP status ---

  public async getBrokerSettings(signal?: AbortSignal): Promise<BrokerSettingsResponse> {
    const raw = await this.requestJson('GET', '/diagnostics/console/broker', 'none', undefined, signal);
    return decodeBrokerSettingsResponse(raw);
  }

  public async probeBroker(signal?: AbortSignal): Promise<BrokerSettingsResponse> {
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/broker/probe',
      'none',
      {},
      signal,
    );
    return decodeBrokerSettingsResponse(raw);
  }

  public async recoverBrokerOwner(signal?: AbortSignal): Promise<BrokerSettingsResponse> {
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/broker/recover-owner',
      'none',
      {},
      signal,
    );
    return decodeBrokerSettingsResponse(raw);
  }

  public async saveBrokerSettings(
    request: BrokerSettingsRequest,
    signal?: AbortSignal,
  ): Promise<BrokerSettingsResponse> {
    const wireBody = {
      mode: request.mode === 'single' ? 'single_node' : 'cluster',
      broker_address: request.brokerAddress,
      operations_address: request.operationsAddress,
      cluster_nodes: request.clusterNodes.map((node, index) => {
        const parsedId = Number.parseInt(node.nodeId.replace(/\D+/g, ''), 10);
        return {
          node_id: Number.isNaN(parsedId) || parsedId <= 0 ? index + 1 : parsedId,
          broker_address: node.brokerAddress,
          operations_address: node.operationsAddress,
        };
      }),
      tls_enabled: request.tlsEnabled,
      quorum_size: request.quorumSize,
      fencing_epoch: request.fencingEpoch,
    };
    const raw = await this.requestJson('POST', '/diagnostics/console/broker', 'none', wireBody, signal);
    return decodeBrokerSettingsResponse(raw);
  }

  public async getCliSettings(signal?: AbortSignal): Promise<CliSettingsResponse> {
    const raw = await this.requestJson('GET', '/diagnostics/console/cli', 'none', undefined, signal);
    return decodeCliSettingsResponse(raw);
  }

  public async getCliQuotas(signal: AbortSignal): Promise<CliQuotasResponse> {
    const raw = await this.requestJson('GET', '/diagnostics/console/cli/quotas', 'none', undefined, signal);
    return decodeCliQuotasResponse(raw);
  }

  public async saveCliPath(
    tool: CliToolKey,
    path: string | null,
    signal?: AbortSignal,
  ): Promise<CliSettingsResponse> {
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/cli/path',
      'none',
      { tool, path },
      signal,
    );
    return decodeCliSettingsResponse(raw);
  }

  public async updateCliEnabled(
    tool: CliToolKey,
    enabled: boolean,
    signal?: AbortSignal,
  ): Promise<CliSettingsResponse> {
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/cli/enabled',
      'none',
      { tool, enabled },
      signal,
    );
    return decodeCliSettingsResponse(raw);
  }

  public async getOAuthMcpStatus(signal?: AbortSignal): Promise<OAuthMcpStatusResponse> {
    const raw = await this.requestJson(
      'GET',
      '/diagnostics/console/oauth-mcp-status',
      'none',
      undefined,
      signal,
    );
    return decodeOAuthMcpStatusResponse(raw);
  }

  public async getRuntimeSettings(signal?: AbortSignal): Promise<ConsoleRuntimeSettingsResponse> {
    const raw = await this.requestJson(
      'GET',
      '/diagnostics/console/runtime-settings',
      'none',
      undefined,
      signal,
    );
    return decodeConsoleRuntimeSettingsResponse(raw);
  }

  public async updateRuntimeSettings(
    request: UpdateConsoleRuntimeSettingsRequest,
    signal?: AbortSignal,
  ): Promise<ConsoleRuntimeSettingsResponse> {
    const raw = await this.requestJson(
      'PUT',
      '/diagnostics/console/runtime-settings',
      'none',
      buildUpdateRuntimeSettingsWireBody(request),
      signal,
    );
    return decodeConsoleRuntimeSettingsResponse(raw);
  }

  public async getDiscussionHarnessTemplate(
    preset?: string | null,
    signal?: AbortSignal,
  ): Promise<DiscussionHarnessTemplate> {
    const query =
      preset !== undefined && preset !== null && preset.trim().length > 0
        ? `?preset=${encodeURIComponent(preset.trim())}`
        : '';
    const raw = await this.requestJson(
      'GET',
      `/diagnostics/console/discussion/harness${query}`,
      'none',
      undefined,
      signal,
    );
    return decodeDiscussionHarnessTemplate(raw);
  }

  public async listDiscussionPersonas(
    signal?: AbortSignal,
  ): Promise<DiscussionPersonaListResponse> {
    const raw = await this.requestJson(
      'GET',
      '/diagnostics/console/discussion/personas',
      'none',
      undefined,
      signal,
    );
    return decodeDiscussionPersonaListResponse(raw);
  }

  public async upsertDiscussionPersona(
    request: UpsertDiscussionPersonaRequest,
    signal?: AbortSignal,
  ): Promise<DiscussionPersonaItem> {
    const wireBody = {
      fileName: request.fileName ?? null,
      tomlContent: request.tomlContent,
      overwrite: request.overwrite === true,
    };
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/discussion/personas',
      'none',
      wireBody,
      signal,
    );
    return decodeDiscussionPersonaItem(raw);
  }

  public async deleteDiscussionPersona(
    personaId: string,
    signal?: AbortSignal,
  ): Promise<DiscussionPersonaDeleteResponse> {
    const raw = await this.requestJson(
      'DELETE',
      `/diagnostics/console/discussion/personas/${encodeURIComponent(personaId)}`,
      'none',
      undefined,
      signal,
    );
    return decodeDiscussionPersonaDeleteResponse(raw);
  }

  public async listModeratorSystemPrompts(signal?: AbortSignal): Promise<ModeratorSystemPromptListResponse> {
    return decodeModeratorSystemPromptListResponse(await this.requestJson('GET', '/diagnostics/console/discussion/moderator-prompts', 'none', undefined, signal));
  }
  public async upsertModeratorSystemPrompt(request: UpsertModeratorSystemPromptRequest, signal?: AbortSignal): Promise<ModeratorSystemPromptItem> {
    return decodeModeratorSystemPromptItem(await this.requestJson('POST', '/diagnostics/console/discussion/moderator-prompts', 'none', buildUpsertModeratorSystemPromptWireBody(request), signal));
  }
  public async deleteModeratorSystemPrompt(promptId: string, signal?: AbortSignal): Promise<ModeratorSystemPromptDeleteResponse> {
    return decodeModeratorSystemPromptDeleteResponse(await this.requestJson('DELETE', `/diagnostics/console/discussion/moderator-prompts/${encodeURIComponent(promptId)}`, 'none', undefined, signal));
  }

  public async listDiscussions(
    workspaceId?: string | null,
    signal?: AbortSignal,
  ): Promise<DiscussionListResponse> {
    const query =
      workspaceId !== undefined && workspaceId !== null && workspaceId.trim().length > 0
        ? `?workspace_id=${encodeURIComponent(workspaceId.trim())}`
        : '';
    return decodeDiscussionListResponse(await this.requestJson('GET', `/diagnostics/console/discussions${query}`, 'none', undefined, signal));
  }

  public async createDiscussion(
    request: CreateDiscussionSessionRequest,
    signal?: AbortSignal,
  ): Promise<DiscussionSessionResponse> {
    return decodeDiscussionSessionResponse(await this.requestJson('POST', '/diagnostics/console/discussions', 'none', buildCreateDiscussionWireBody(request), signal));
  }

  public async getDiscussion(
    sessionId: string,
    signal?: AbortSignal,
  ): Promise<DiscussionSessionResponse> {
    return decodeDiscussionSessionResponse(await this.requestJson('GET', `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}`, 'none', undefined, signal));
  }

  public async updateDiscussion(
    sessionId: string,
    patch: UpdateDiscussionSessionRequest,
    signal?: AbortSignal,
  ): Promise<DiscussionSessionResponse> {
    const wireBody: Record<string, unknown> = {
      title: patch.title ?? null,
      favorite: patch.favorite ?? null,
      ...(patch.adrReceipt !== undefined ? { adrReceipt: patch.adrReceipt } : {}),
      ...(patch.planLaunch !== undefined ? { planLaunch: patch.planLaunch } : {}),
    };
    return decodeDiscussionSessionResponse(await this.requestJson('PATCH', `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}`, 'none', wireBody, signal));
  }

  public async deleteDiscussion(
    sessionId: string,
    signal?: AbortSignal,
  ): Promise<DiscussionDeleteResponse> {
    return decodeDiscussionDeleteResponse(await this.requestJson('DELETE', `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}`, 'none', undefined, signal));
  }

  public async submitDiscussionIntervention(
    sessionId: string,
    text: string,
    signal?: AbortSignal,
    requestIdOrOptions?: string | SubmitDiscussionInterventionOptions,
  ): Promise<DiscussionSessionResponse> {
    return decodeDiscussionSessionResponse(await this.requestJson('POST', `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/interventions`, 'none', buildDiscussionInterventionWireBody(text, requestIdOrOptions), signal));
  }

  public async submitDiscussionExtensionDecision(
    sessionId: string,
    request: DiscussionExtensionDecisionRequest,
    signal?: AbortSignal,
  ): Promise<DiscussionSessionResponse> {
    return decodeDiscussionSessionResponse(await this.requestJson('POST', `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/extension-decision`, 'none', { approve: request.approve, ...(request.extraRounds !== undefined ? { extraRounds: request.extraRounds } : {}) }, signal));
  }

  public async stopDiscussion(
    sessionId: string,
    signal?: AbortSignal,
  ): Promise<DiscussionSessionResponse> {
    return decodeDiscussionSessionResponse(await this.requestJson('POST', `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/stop`, 'none', undefined, signal));
  }

  public async resumeDiscussionSession(
    sessionId: string,
    request: ResumeDiscussionSessionRequest = {},
    signal?: AbortSignal,
  ): Promise<DiscussionSessionResponse> {
    return decodeDiscussionSessionResponse(await this.requestJson('POST', `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/resume`, 'none', buildResumeDiscussionWireBody(request), signal));
  }

  public async forkDiscussionSession(
    sessionId: string,
    request: ForkDiscussionSessionRequest,
    signal?: AbortSignal,
  ): Promise<DiscussionSessionResponse> {
    return decodeDiscussionSessionResponse(await this.requestJson('POST', `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/fork`, 'none', buildForkDiscussionWireBody(request), signal));
  }

  public async planDiscussionHandoff(
    sessionId: string,
    request: PlanDiscussionHandoffRequest = {},
    signal?: AbortSignal,
  ): Promise<DiscussionPlanHandoffResponse> {
    const raw = await this.requestJson(
      'POST',
      `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/plan-handoff`,
      'none',
      { additionalInstructions: request.additionalInstructions ?? null },
      signal,
    );
    return decodeDiscussionPlanHandoffResponse(raw);
  }

  public async createScheduleHandoff(
    sessionId: string,
    request: ScheduleDiscussionHandoffRequest = {},
    signal?: AbortSignal,
  ): Promise<DiscussionScheduleHandoffResponse> {
    const raw = await this.requestJson('POST', `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/schedule-handoff`, 'none', { additionalInstructions: request.additionalInstructions ?? null }, signal);
    return decodeDiscussionScheduleHandoffResponse(raw);
  }

  public async streamDiscussionPlanHandoff(
    sessionId: string,
    request: PlanDiscussionHandoffRequest = {},
    onFrame: (frame: DiscussionPlanHandoffStreamFrame) => void,
    signal?: AbortSignal,
  ): Promise<DiscussionPlanHandoffResponse> {
    const url = `${this.baseUrl}/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/plan-handoff/stream`;
    const response = await this.performFetch(
      url,
      {
        method: 'POST',
        headers: {
          Accept: 'text/event-stream',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          additionalInstructions: request.additionalInstructions ?? null,
        }),
      },
      signal,
    );
    if (!response.ok) {
      const errorText = await response.text();
      throw extractGatewayError(response.status, errorText);
    }
    if (response.body === null) {
      throw new GatewayHttpError(response.status, 'EMPTY_STREAM', 'SSE response body was null');
    }
    let finalResponse: DiscussionPlanHandoffResponse | null = null;
    for await (const rawFrame of readSseFrames(response.body, signal)) {
      const decoded = decodeDiscussionPlanHandoffStreamFrame(rawFrame);
      if (decoded === null) {
        continue;
      }
      onFrame(decoded);
      if (decoded.kind === 'error') {
        throw new GatewayHttpError(
          503,
          decoded.data.code,
          decoded.data.message,
          decoded.data.retryable,
        );
      }
      if (decoded.kind === 'done') {
        finalResponse = decoded.data;
      }
    }
    if (signal?.aborted === true) {
      throw new DOMException('The operation was aborted.', 'AbortError');
    }
    if (finalResponse === null) {
      throw new GatewayHttpError(
        502,
        'STREAM_ENDED_WITHOUT_DONE',
        'Discussion plan handoff SSE stream closed without emitting a done frame',
      );
    }
    return finalResponse;
  }

  public async createDiscussionAdrDraft(
    sessionId: string,
    request: CreateDiscussionAdrDraftRequest = {},
    signal?: AbortSignal,
  ): Promise<DiscussionAdrDraftResponse> {
    const raw = await this.requestJson(
      'POST',
      `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/adr-draft`,
      'none',
      { projectSlug: request.projectSlug ?? null },
      signal,
    );
    return decodeDiscussionAdrDraftResponse(raw);
  }

  public async commitDiscussionAdr(
    sessionId: string,
    request: CommitDiscussionAdrRequest,
    signal?: AbortSignal,
  ): Promise<CommitDiscussionAdrResponse> {
    const raw = await this.requestJson(
      'POST',
      `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/adr-commit`,
      'none',
      {
        title: request.title,
        path: request.path,
        project: request.project ?? null,
        tags: request.tags,
        markdownBody: request.markdownBody,
        approvalToken: request.approvalToken,
        humanApproved: request.humanApproved,
      },
      signal,
    );
    return decodeCommitDiscussionAdrResponse(raw);
  }

  public async createDiscussionCompaction(
    sessionId: string,
    request: CreateDiscussionCompactionRequest = {},
    signal?: AbortSignal,
  ): Promise<DiscussionSessionResponse> {
    const trimmedFocus = request.focusNote?.trim() ?? '';
    const raw = await this.requestJson(
      'POST',
      `/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/compactions`,
      'none',
      {
        focusNote: trimmedFocus.length > 0 ? trimmedFocus : null,
      },
      signal,
    );
    return decodeDiscussionSessionResponse(raw);
  }

  public async verifyDiscussionCitations(
    request: VerifyDiscussionCitationsRequest,
    signal?: AbortSignal,
  ): Promise<VerifyDiscussionCitationsResponse> {
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/discussion/verify-citations',
      'none',
      {
        workspacePath: request.workspacePath,
        targets: request.targets,
      },
      signal,
    );
    return decodeVerifyDiscussionCitationsResponse(raw);
  }

  public async readDiscussionSourceSnippet(
    request: ReadDiscussionSourceSnippetRequest,
    signal?: AbortSignal,
  ): Promise<DiscussionSourceSnippetResponse> {
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/discussion/source-snippet',
      'none',
      {
        workspacePath: request.workspacePath,
        relativePath: request.relativePath,
        startLine: request.startLine ?? null,
        endLine: request.endLine ?? null,
      },
      signal,
    );
    return decodeDiscussionSourceSnippetResponse(raw);
  }

  public async streamDiscussion(
    sessionId: string,
    onFrame: (frame: DiscussionStreamFrame) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    const url = `${this.baseUrl}/diagnostics/console/discussions/${encodeURIComponent(sessionId)}/stream`;
    const response = await this.performFetch(
      url,
      {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
        },
      },
      signal,
    );
    if (!response.ok) {
      const errorText = await response.text();
      throw extractGatewayError(response.status, errorText);
    }
    if (response.body === null) {
      throw new GatewayHttpError(response.status, 'EMPTY_STREAM', 'SSE response body was null');
    }
    for await (const rawFrame of readSseFrames(response.body, signal)) {
      const decoded = decodeDiscussionStreamFrame(rawFrame);
      if (decoded !== null) {
        onFrame(decoded);
      }
    }
  }

  // --- Native Organizations (`/orchestrations/projects/{projectId}/organization`, `/orchestrations/organizations/{id}*`) ---

  public async getProjectOrganization(projectId: string, signal?: AbortSignal): Promise<ProjectOrganization> {
    const raw = await this.requestJson('GET', projectOrganizationPath(projectId), 'orchestration', undefined, signal);
    return decodeProjectOrganization(raw, projectId);
  }

  /** The gateway resolves the project's workspace; the client never sends one. */
  public async createProjectOrganization(projectId: string, request: CreateNativeOrganizationRequest, signal?: AbortSignal): Promise<CreateNativeOrganizationResponse> {
    const raw = await this.requestJson('POST', `${projectOrganizationPath(projectId)}/create`, 'project-provision', request, signal);
    return decodeCreateNativeOrganizationResponse(raw, request);
  }

  public async getNativeOrganizationLedger(organizationId: string, signal?: AbortSignal): Promise<NativeOrganizationLedger> {
    const raw = await this.requestJson('GET', organizationLedgerPath(organizationId), 'orchestration', undefined, signal);
    return decodeNativeOrganizationLedger(raw, organizationId);
  }

  public async createNativeTeam(organizationId: string, request: CreateNativeTeamRequest, signal?: AbortSignal): Promise<NativeTeamMutationResponse> {
    assertNativeTeamCreateBody(request);
    const raw = await this.requestJson('POST', organizationTeamsPath(organizationId), 'orchestration', buildCreateNativeTeamWireBody(request), signal);
    return decodeNativeTeamMutationResponse(raw, organizationId, request.teamId);
  }

  public async mutateNativeTeam(organizationId: string, teamId: string, action: NativeTeamAction, request: AddNativeTeamMemberRequest | RemoveNativeTeamMemberRequest | RetireNativeTeamRequest, signal?: AbortSignal): Promise<NativeTeamMutationResponse> {
    assertExpectedTeamRevision(request.expectedTeamRevision);
    const raw = await this.requestJson('POST', organizationTeamActionPath(organizationId, teamId, action), 'orchestration', buildMutateNativeTeamWireBody(action, request), signal);
    return decodeNativeTeamMutationResponse(raw, organizationId, teamId);
  }

  // --- Organization missions (`…/teams/{teamId}/missions*`, Organization slice 2) ---

  public async listOrganizationMissions(organizationId: string, teamId: string, signal?: AbortSignal): Promise<OrganizationMissionList> {
    const raw = await this.requestJson('GET', organizationMissionsPath(organizationId, teamId), 'orchestration', undefined, signal);
    return decodeOrganizationMissionList(raw, teamId);
  }

  public launchOrganizationCollaboration(organizationId: string, request: OrganizationCollabLaunchRequest, signal?: AbortSignal): Promise<OrganizationCollabInspection> {
    return postOrganizationCollaborationLaunch((m, p, a, b, s) => this.requestJson(m, p, a, b, s), organizationId, request, signal);
  }

  public listOrganizationCollaborations(organizationId: string, limit?: number, signal?: AbortSignal): Promise<OrganizationCollabListResponse> {
    return fetchOrganizationCollaborations((m, p, a, b, s) => this.requestJson(m, p, a, b, s), organizationId, limit, signal);
  }

  public inspectOrganizationCollaboration(organizationId: string, collabSessionId: string, signal?: AbortSignal): Promise<OrganizationCollabInspection> {
    return fetchOrganizationCollaborationDetail((m, p, a, b, s) => this.requestJson(m, p, a, b, s), organizationId, collabSessionId, signal);
  }

  public async getOrganizationMission(organizationId: string, teamId: string, missionId: string, signal?: AbortSignal): Promise<OrganizationMission> {
    const raw = await this.requestJson('GET', organizationMissionPath(organizationId, teamId, missionId), 'orchestration', undefined, signal);
    return decodeOrganizationMissionDetail(raw, { organizationId, teamId, missionId });
  }

  /** One of the ten mission POSTs; the response carries the whole mission and the team's leadership. */
  public async sendOrganizationMissionCommand(organizationId: string, teamId: string, command: MissionCommand, signal?: AbortSignal): Promise<OrganizationMissionMutationResponse> {
    const { path, body, missionId } = missionCommandRequest(organizationId, teamId, command);
    const raw = await this.requestJson('POST', path, 'orchestration', body, signal);
    return decodeOrganizationMissionMutation(raw, { organizationId, teamId, missionId });
  }

  // --- Team governance (`…/teams/{teamId}/governance*`, Organization slices 3 and 5) ---

  public async getOrganizationTeamGovernance(organizationId: string, teamId: string, signal?: AbortSignal): Promise<OrganizationTeamGovernance> {
    const raw = await this.requestJson('GET', organizationGovernancePath(organizationId, teamId), 'orchestration', undefined, signal);
    return decodeOrganizationTeamGovernance(raw, teamId);
  }

  public async getOrganizationMotion(organizationId: string, teamId: string, motionId: string, signal?: AbortSignal): Promise<OrganizationMotion> {
    const raw = await this.requestJson('GET', organizationMotionPath(organizationId, teamId, motionId), 'orchestration', undefined, signal);
    return decodeOrganizationMotionDetail(raw, { organizationId, teamId, motionId });
  }

  /** The owner asks the team to vote on its leader; the response carries the new motion and the team's leadership. */
  public async openOrganizationRecall(organizationId: string, teamId: string, body: OpenRecallBody, signal?: AbortSignal): Promise<OrganizationGovernanceMutationResponse> {
    const request = openRecallRequest(organizationId, teamId, body);
    const raw = await this.requestJson('POST', request.path, 'orchestration', request.body, signal);
    return decodeOrganizationGovernanceMutation(raw, { organizationId, teamId, motionId: body.motionId });
  }

  /** Runs the team's due governance steps now; it cannot skip a deadline or write an opinion, ballot, statement or judgment. */
  public async advanceOrganizationGovernance(organizationId: string, teamId: string, body: GovernanceAdvanceBody, signal?: AbortSignal): Promise<OrganizationGovernanceAdvanceResponse> {
    const raw = await this.requestJson('POST', governanceAdvancePath(organizationId, teamId), 'orchestration', { requestId: body.requestId }, signal);
    return decodeOrganizationGovernanceAdvance(raw, { teamId, requestId: body.requestId });
  }

  // --- Successor selection (`…/governance/successor-selections*`, `…/owner-decisions*`, Organization slice 4) ---

  public async getOrganizationSuccessorSelection(organizationId: string, teamId: string, selectionId: string, signal?: AbortSignal): Promise<SuccessorSelection> {
    const raw = await this.requestJson('GET', successorSelectionPath(organizationId, teamId, selectionId), 'orchestration', undefined, signal);
    return decodeOrganizationSuccessorSelection(raw, { organizationId, teamId, selectionId });
  }

  public async resolveOrganizationOwnerDecision(organizationId: string, teamId: string, decisionId: string, body: OwnerDecisionResolveBody, signal?: AbortSignal): Promise<OwnerDecisionResolveResponse> {
    const wire = { requestId: body.requestId, resolution: body.resolution };
    const raw = await this.requestJson('POST', ownerDecisionResolvePath(organizationId, teamId, decisionId), 'orchestration', wire, signal);
    return decodeOwnerDecisionResolve(raw, decisionId);
  }

  public async getOwnerDecisionInbox(signal?: AbortSignal): Promise<OwnerDecisionInbox> {
    const raw = await this.requestJson('GET', '/orchestrations/owner-decisions', 'orchestration', undefined, signal);
    return decodeOwnerDecisionInbox(raw);
  }

  public async getProjectSituationBoard(
    projectId: string,
    signal?: AbortSignal,
  ): Promise<ProjectSituationBoardResponse> {
    const path = `/orchestrations/projects/${encodeURIComponent(projectId)}/situation-board`;
    const raw = await this.requestJson('GET', path, 'orchestration', undefined, signal);
    return decodeProjectSituationBoardResponse(raw, projectId);
  }

  // --- Organization governance (`/organizations/{organizationId}/governance*`, Organization slice 6) ---

  public async getOrchestratorGovernance(organizationId: string, signal?: AbortSignal): Promise<OrchestratorGovernance> {
    const raw = await this.requestJson('GET', orchestratorGovernancePath(organizationId), 'orchestration', undefined, signal);
    return decodeOrchestratorGovernance(raw, organizationId);
  }

  public async getOrchestratorMotion(organizationId: string, motionId: string, signal?: AbortSignal): Promise<OrchestratorMotion> {
    const raw = await this.requestJson('GET', orchestratorMotionPath(organizationId, motionId), 'orchestration', undefined, signal);
    return decodeOrchestratorMotionDetail(raw, { organizationId, motionId });
  }

  public async getOrchestratorSelection(organizationId: string, selectionId: string, signal?: AbortSignal): Promise<OrchestratorSelection> {
    const raw = await this.requestJson('GET', orchestratorSelectionPath(organizationId, selectionId), 'orchestration', undefined, signal);
    return decodeOrchestratorSelectionDetail(raw, { organizationId, selectionId });
  }

  /** The owner asks the team leaders to vote on the Orchestrator (or, with too few leaders, opens the owner's review). */
  public async openOrchestratorRecall(organizationId: string, body: OrchestratorRecallOpenBody, signal?: AbortSignal): Promise<OrchestratorRecallOpenResponse> {
    const request = orchestratorRecallOpenRequest(organizationId, body);
    const raw = await this.requestJson('POST', request.path, 'orchestration', request.body, signal);
    return decodeOrchestratorRecallOpen(raw, organizationId);
  }

  /** Runs the organization's due governance steps now; it records no opinion, ballot, statement or judgment. */
  public async advanceOrchestratorGovernance(organizationId: string, body: GovernanceAdvanceBody, signal?: AbortSignal): Promise<OrchestratorAdvanceResponse> {
    const raw = await this.requestJson('POST', orchestratorAdvancePath(organizationId), 'orchestration', { requestId: body.requestId }, signal);
    return decodeOrchestratorAdvance(raw, { organizationId, requestId: body.requestId });
  }

  public async resolveOrchestratorDecision(
    organizationId: string,
    decision: Pick<OrchestratorDecision, 'decisionId' | 'allowedResolutions' | 'appointment'>,
    body: OrchestratorDecisionResolveBody,
    signal?: AbortSignal,
  ): Promise<OrchestratorDecisionResolveResponse> {
    const request = orchestratorDecisionResolveRequest(organizationId, decision, body);
    const raw = await this.requestJson('POST', request.path, 'orchestration', request.body, signal);
    return decodeOrchestratorDecisionResolve(raw, decision.decisionId);
  }

  // --- Console Notifications (Redis Pub/Sub + 3-Day TTL) ---

  public async listConsoleNotifications(
    signal?: AbortSignal,
  ): Promise<ConsoleNotificationListResponse> {
    const raw = await this.requestJson(
      'GET',
      '/diagnostics/console/notifications',
      'none',
      undefined,
      signal,
    );
    return decodeConsoleNotificationListResponse(raw);
  }

  public async publishConsoleNotification(
    request: PublishConsoleNotificationRequest,
    signal?: AbortSignal,
  ): Promise<ConsoleNotificationItem> {
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/notifications',
      'none',
      buildPublishNotificationWireBody(request),
      signal,
    );
    return decodeConsoleNotificationItem(raw);
  }

  public async triageConsoleNotifications(
    request: TriageConsoleNotificationsRequest,
    signal?: AbortSignal,
  ): Promise<ConsoleNotificationTriageResponse> {
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/notifications/triage',
      'none',
      {
        action: request.action,
        ...(request.notificationIds !== undefined
          ? { notificationIds: request.notificationIds }
          : {}),
        ...(request.category !== undefined
          ? { category: toWireNotificationCategory(request.category) }
          : {}),
        ...(request.projectId !== undefined ? { projectId: request.projectId } : {}),
      },
      signal,
    );
    return decodeConsoleNotificationTriageResponse(raw);
  }

  public async markConsoleNotificationRead(
    notificationId: string,
    signal?: AbortSignal,
  ): Promise<ConsoleNotificationMutationResponse> {
    const raw = await this.requestJson(
      'POST',
      `/diagnostics/console/notifications/${encodeURIComponent(notificationId)}/read`,
      'none',
      {},
      signal,
    );
    return decodeConsoleNotificationMutationResponse(raw);
  }

  public async markAllConsoleNotificationsRead(
    signal?: AbortSignal,
  ): Promise<ConsoleNotificationMutationResponse> {
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/notifications/read-all',
      'none',
      {},
      signal,
    );
    return decodeConsoleNotificationMutationResponse(raw);
  }

  public async deleteConsoleNotification(
    notificationId: string,
    signal?: AbortSignal,
  ): Promise<ConsoleNotificationMutationResponse> {
    const raw = await this.requestJson(
      'DELETE',
      `/diagnostics/console/notifications/${encodeURIComponent(notificationId)}`,
      'none',
      undefined,
      signal,
    );
    return decodeConsoleNotificationMutationResponse(raw);
  }

  public async clearConsoleNotifications(
    signal?: AbortSignal,
  ): Promise<ConsoleNotificationMutationResponse> {
    const raw = await this.requestJson(
      'DELETE',
      '/diagnostics/console/notifications',
      'none',
      undefined,
      signal,
    );
    return decodeConsoleNotificationMutationResponse(raw);
  }

  public async streamConsoleNotifications(
    onEvent: (event: ConsoleNotificationPubSubEvent) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    const url = `${this.baseUrl}/diagnostics/console/notifications/stream`;
    const response = await this.performFetch(
      url,
      {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
        },
      },
      signal,
    );
    if (!response.ok) {
      const errorText = await response.text();
      throw extractGatewayError(response.status, errorText);
    }
    if (response.body === null) {
      throw new GatewayHttpError(response.status, 'EMPTY_STREAM', 'SSE response body was null');
    }
    for await (const rawFrame of readSseFrames(response.body, signal)) {
      const decoded = decodeConsoleNotificationStreamFrame(rawFrame);
      if (decoded !== null) {
        onEvent(decoded);
      }
    }
  }

  // --- Forge Endpoints ---

  public async listForgeLocations(signal?: AbortSignal): Promise<readonly ForgeLocationEntry[]> {
    const body = {
      forge_api: 1,
      request_id: createRequestId(),
      op: CanonicalRpcMethod.LOCATION_LIST,
      payload: {},
    };
    const raw = await this.requestJson('POST', '/forges/locations/list', 'forge', body, signal);
    return decodeForgeLocationList(raw);
  }

  public async listForgeWorkspaceScopeSnapshot(
    locationId: LocationId,
    expectedRevision: LocationRevision,
    signal?: AbortSignal,
  ): Promise<readonly ForgeWorkspaceEntry[]> {
    const body = {
      forge_api: 1,
      request_id: createRequestId(),
      op: CanonicalRpcMethod.WORKSPACE_SCOPE_SNAPSHOT,
      payload: {
        location_id: locationId,
        expected_revision: expectedRevision,
      },
    };
    const raw = await this.requestJson(
      'POST',
      '/forges/workspaces/scope-snapshot',
      'forge',
      body,
      signal,
    );
    return decodeForgeWorkspaceList(raw);
  }

  public async listForgeWorkspaces(
    locationId: LocationId,
    expectedRevision: LocationRevision,
    signal?: AbortSignal,
  ): Promise<readonly ForgeWorkspaceEntry[]> {
    const body = {
      forge_api: 1,
      request_id: createRequestId(),
      op: CanonicalRpcMethod.WORKSPACE_LIST_LEGACY,
      payload: {
        location_id: locationId,
        expected_revision: expectedRevision,
      },
    };
    const raw = await this.requestJson('POST', '/forges/workspaces/list', 'forge', body, signal);
    return decodeForgeWorkspaceList(raw);
  }

  public async listForgeActivities(
    payload: ForgeActivityListPayload,
    signal?: AbortSignal,
  ): Promise<ForgeActivityListResult> {
    const boundedLimit =
      payload.limit !== undefined && Number.isSafeInteger(payload.limit) && payload.limit > 0
        ? Math.min(256, payload.limit)
        : 32;
    const requestPayload = {
      locator: payload.locator,
      workspace_id: payload.workspace_id,
      workspace_revision: Number(payload.workspace_revision),
      limit: boundedLimit,
    };
    const body = {
      forge_api: 1,
      request_id: createRequestId(),
      op: CanonicalRpcMethod.ACTIVITY_LIST,
      payload: requestPayload,
    };
    const raw = await this.requestJson('POST', '/forges/activities/list', 'forge', body, signal);
    return decodeForgeActivityListEnvelope(raw, requestPayload);
  }

  public async listForgeGoals(
    request: ForgeGoalListRequest,
    signal?: AbortSignal,
  ): Promise<ForgeGoalListResponse> {
    if (!Number.isSafeInteger(request.limit) || request.limit < 1 || request.limit > 100) {
      throw new RangeError('Forge Goal list limit must be a safe integer between 1 and 100');
    }
    const scope: ForgeDashboardScope = {
      workspaceId: request.scope.workspaceId,
      locationId: request.scope.locationId,
      locationRevision: request.scope.locationRevision,
      workspaceRevision: request.scope.workspaceRevision,
      locator: request.scope.locator,
    };
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/workspaces/${request.scope.workspaceId}/forge/goal-list`,
      'orchestration',
      {
        scope,
        sessionId: request.sessionId,
        activityId: request.activityId,
        limit: request.limit,
      },
      signal,
    );
    return decodeForgeGoalListResponse(raw, request.scope.workspaceId);
  }

  public async readForgeDagProgress(
    request: ForgeDagProgressRequest,
    signal?: AbortSignal,
  ): Promise<ForgeDagProgressResponse> {
    const scope: ForgeDashboardScope = {
      workspaceId: request.scope.workspaceId,
      locationId: request.scope.locationId,
      locationRevision: request.scope.locationRevision,
      workspaceRevision: request.scope.workspaceRevision,
      locator: request.scope.locator,
    };
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/workspaces/${request.scope.workspaceId}/forge/dag-progress`,
      'orchestration',
      {
        scope,
        sessionId: request.sessionId,
        activityId: request.activityId,
        goalId: request.goalId,
      },
      signal,
    );
    return decodeForgeDagProgressResponse(raw, {
      workspaceId: request.scope.workspaceId,
      activityId: request.activityId,
      goalId: request.goalId,
    });
  }

  public async readCurrentDag(
    scope: ForgeWorkspaceScope,
    goalId: GoalId,
    signal?: AbortSignal,
  ): Promise<ForgeDagCurrentResult> {
    const body = {
      forge_api: 1,
      request_id: createRequestId(),
      op: 'dag.read_current',
      payload: {
        scope,
        goal_id: goalId,
      },
    };
    const raw = await this.requestJson('POST', '/forges/dags/current', 'forge', body, signal);
    return decodeForgeDagCurrentEnvelope(raw);
  }

  public async readForgeWriterLease(
    request: ForgeWriterLeaseGetRequest,
    signal?: AbortSignal,
  ): Promise<ForgeWriterLeaseGetResult> {
    if (!Number.isSafeInteger(request.expectedRevision) || request.expectedRevision <= 0) {
      throw new RangeError('Writer lease expected revision must be a positive safe integer');
    }
    const body = {
      forge_api: 1,
      request_id: createRequestId(),
      op: CanonicalRpcMethod.WRITER_LEASE_GET,
      payload: {
        scope: request.scope,
        writer_lease_id: request.writerLeaseId,
        expected_revision: request.expectedRevision,
      },
    };
    const raw = await this.requestJson(
      'POST',
      '/forges/writer-leases/get',
      'forge',
      body,
      signal,
    );
    return decodeForgeWriterLeaseGetEnvelope(raw, request);
  }

  public async settleDag(
    payload: ForgeDagSettleRequestPayload,
    signal?: AbortSignal,
  ): Promise<ForgeDagSettleResult> {
    const body = {
      forge_api: 1,
      request_id: createRequestId(),
      op: 'dag.settle',
      payload,
    };
    const raw = await this.requestJson('POST', '/forges/dags/settle', 'forge', body, signal);
    return decodeForgeDagSettleEnvelope(raw);
  }

  // --- Orchestration Profiles & Workspace Scopes ---

  public async listProfiles(limit?: number, signal?: AbortSignal): Promise<readonly AgentProfile[]> {
    const query = limit !== undefined ? `?limit=${String(limit)}` : '';
    const raw = await this.requestJson(
      'GET',
      `/orchestrations/profiles${query}`,
      'orchestration',
      undefined,
      signal,
    );
    return decodeAgentProfileList(raw);
  }

  public async getProfile(profileId: ProfileId, signal?: AbortSignal): Promise<AgentProfile> {
    const raw = await this.requestJson(
      'GET',
      `/orchestrations/profiles/${profileId}`,
      'orchestration',
      undefined,
      signal,
    );
    return decodeAgentProfileById(raw, profileId);
  }

  public async listWorkspaceScopes(
    signal?: AbortSignal,
  ): Promise<readonly RegisteredWorkspaceScope[]> {
    const raw = await this.requestJson(
      'GET',
      '/orchestrations/workspaces/scopes',
      'orchestration',
      undefined,
      signal,
    );
    return decodeWorkspaceScopeList(raw);
  }

  public async registerWorkspaceScope(
    request: RegisterWorkspaceScopeRequest,
    signal?: AbortSignal,
  ): Promise<RegisteredWorkspaceScope> {
    const raw = await this.requestJson(
      'POST',
      '/orchestrations/workspaces/scopes',
      'orchestration',
      request,
      signal,
    );
    return decodeRegisteredWorkspaceScope(raw, 'orchestration.registerScope');
  }

  // --- Orchestration DAG Run Endpoints ---

  public async forgeCreateDagRun(
    workspaceId: WorkspaceId,
    request: ForgeCreateDagRunRequest,
    signal?: AbortSignal,
  ): Promise<ForgeCreateDagRunResponse> {
    if (request.scope.workspaceId !== workspaceId) {
      throw new WireDecodeError('orchestration.dagRun.forgeCreate.scope.workspaceId', 'does not match the requested Workspace path');
    }
    const raw = await this.requestJson('POST', `/orchestrations/workspaces/${workspaceId}/dag-runs/forge-create`, 'orchestration', request, signal);
    return decodeForgeCreateDagRunResponse(raw, workspaceId);
  }

  public async launchConsoleDagRun(
    workspaceId: WorkspaceId,
    request: ConsoleLaunchDagRunRequest,
    signal?: AbortSignal,
  ): Promise<ConsoleLaunchDagRunResponse> {
    if (request.scope.workspace_id !== workspaceId) {
      throw new WireDecodeError('console.dagRun.launch.scope.workspace_id', 'does not match the requested Workspace path');
    }
    const { teamId, organizationId, ...restRequest } = request;
    const trimmedTeamId = typeof teamId === 'string' ? teamId.trim() : '';
    const trimmedOrganizationId = trimmedTeamId.length > 0 && typeof organizationId === 'string' ? organizationId.trim() : '';
    const wireRequest = {
      ...restRequest,
      ...(trimmedTeamId.length > 0 ? { teamId: trimmedTeamId } : {}),
      ...(trimmedOrganizationId.length > 0 ? { organizationId: trimmedOrganizationId } : {}),
    };
    const raw = await this.requestJson('POST', `/diagnostics/console/workspaces/${workspaceId}/dag-runs/launch`, 'none', wireRequest, signal);
    return decodeConsoleLaunchDagRunResponse(raw, workspaceId);
  }

  public async launchDagRun(
    workspaceId: WorkspaceId,
    request: LaunchDagRunRequest,
    signal?: AbortSignal,
  ): Promise<LaunchDagRunResponse> {
    if (request.scope !== undefined && request.scope.workspaceId !== workspaceId) {
      throw new WireDecodeError('orchestration.dagRun.launch.scope.workspaceId', 'does not match the requested Workspace path');
    }
    const raw = await this.requestJson('POST', `/orchestrations/workspaces/${workspaceId}/dag-runs/launch`, 'orchestration', request, signal);
    return decodeLaunchDagRunResponse(raw, workspaceId);
  }

  public async pauseDagRun(
    workspaceId: WorkspaceId,
    dagRunId: DagRunId,
    request: PauseDagRunRequest = {},
    signal?: AbortSignal,
  ): Promise<DagRunDriverControlResponse> {
    const raw = await this.requestJson('POST', `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}/pause`, 'orchestration', request, signal);
    return decodeDagRunDriverControlResponse(raw, { workspaceId, dagRunId, path: 'orchestration.dagRun.pause' });
  }

  public async resumeDagRun(
    workspaceId: WorkspaceId,
    dagRunId: DagRunId,
    request: ResumeDagRunRequest,
    signal?: AbortSignal,
  ): Promise<DagRunDriverControlResponse> {
    const raw = await this.requestJson('POST', `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}/resume`, 'orchestration', request, signal);
    return decodeDagRunDriverControlResponse(raw, { workspaceId, dagRunId, path: 'orchestration.dagRun.resume' });
  }

  public async addDagRunMember(
    workspaceId: WorkspaceId,
    dagRunId: DagRunId,
    request: AddDagRunMemberRequest,
    signal?: AbortSignal,
  ): Promise<DagRunMember> {
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}/members`,
      'orchestration',
      request,
      signal,
    );
    return decodeAddDagRunMemberResponse(raw, {
      workspaceId,
      dagRunId,
      memberId: request.memberId,
    });
  }

  public async dispatchDagRunTurn(
    workspaceId: WorkspaceId,
    dagRunId: DagRunId,
    memberId: DagRunMemberId,
    request: DispatchDagRunTurnRequest,
    signal?: AbortSignal,
  ): Promise<DagRunDispatchTurnResponse> {
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}/members/${memberId}/turns/dispatch`,
      'orchestration',
      request,
      signal,
    );
    return decodeDagRunDispatchReceipt(raw, {
      workspaceId,
      dagRunId,
      memberId,
      snapshotId: request.snapshotId,
      activityId: request.activityId,
    });
  }

  public async dispatchForgeDagRunTurn(
    workspaceId: WorkspaceId,
    dagRunId: DagRunId,
    memberId: DagRunMemberId,
    request: ForgeDispatchDagRunTurnRequest,
    signal?: AbortSignal,
  ): Promise<DagRunDispatchTurnResponse> {
    if (request.scope.workspace_id !== workspaceId) {
      throw new WireDecodeError(
        'mixed.dagRun.forgeDispatch.scope.workspace_id',
        'does not match the requested Workspace path',
      );
    }
    const raw = await this.requestJson(
      'POST',
      `/mixed/workspaces/${workspaceId}/dag-runs/${dagRunId}/members/${memberId}/forge-dispatch`,
      'mixed',
      request,
      signal,
    );
    return decodeDagRunDispatchReceipt(raw, {
      workspaceId,
      dagRunId,
      memberId,
      snapshotId: request.snapshotId,
      activityId: null,
    });
  }

  public async listDagRuns(
    workspaceId: WorkspaceId,
    limit?: number,
    signal?: AbortSignal,
  ): Promise<readonly DagRun[]> {
    const query = limit !== undefined ? `?limit=${String(limit)}` : '';
    const raw = await this.requestJson(
      'GET',
      `/orchestrations/workspaces/${workspaceId}/dag-runs${query}`,
      'orchestration',
      undefined,
      signal,
    );
    return scopedRunList(decodeDagRunList(raw), workspaceId);
  }

  public async inspectDagRun(
    workspaceId: WorkspaceId,
    dagRunId: DagRunId,
    signal?: AbortSignal,
  ): Promise<DagRunInspection> {
    const raw = await this.requestJson(
      'GET',
      `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}`,
      'orchestration',
      undefined,
      signal,
    );
    return scopedInspection(decodeDagRunInspection(raw), workspaceId, dagRunId);
  }

public async getDagRunUsage(
  workspaceId: WorkspaceId,
  dagRunId: DagRunId,
  signal?: AbortSignal,
): Promise<DagRunUsage> {
  const raw = await this.requestJson(
    'GET',
    `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}/usage`,
    'orchestration',
    undefined,
    signal,
  );
  return decodeDagRunUsage(raw, { workspaceId, dagRunId });
}

public async getDagRunConvergence(
    workspaceId: WorkspaceId,
    dagRunId: DagRunId,
    signal?: AbortSignal,
  ): Promise<ConsoleDagRunConvergenceResponse> {
    return fetchDagRunConvergence(
      (method, path, authMode, body, sig) =>
        this.requestJson(method, path, authMode, body, sig),
      workspaceId,
      dagRunId,
      signal,
    );
  }

  public getSystemHealth(projectId?: string | null, signal?: AbortSignal): Promise<ConsoleSystemHealthResponse> {
    return fetchConsoleSystemHealth(this.wave2Req, projectId, signal);
  }
  public runDoctorPlaybook(request: ConsoleDoctorActionRequest, signal?: AbortSignal): Promise<ConsoleDoctorReceiptResponse> {
    return postConsoleDoctorRun(this.wave2Req, request, signal);
  }
  public evaluateAutopilotPreflightCoverage(
    request: AutopilotPreflightCoverageRequest,
    signal?: AbortSignal,
  ): Promise<AutopilotPreflightCoverageResponse> {
    return postAutopilotPreflightCoverage(this.wave2Req, request, signal);
  }
  public listPendingMemoryAdmissions(signal?: AbortSignal): Promise<PendingMemoryAdmissionsResponse> {
    return fetchPendingMemoryAdmissions(this.wave2Req, signal);
  }
  public decideMemoryAdmission(
    decisionId: string,
    request: DecideDeferredMemoryRequest,
    signal?: AbortSignal,
  ): Promise<DagMemoryAdmissionReceipt> {
    return postDecideMemoryAdmission(this.wave2Req, decisionId, request, signal);
  }
  public listMcpRegistry(
    optionsOrSignal?: ListMcpRegistryOptions | AbortSignal,
  ): Promise<ConsoleMcpRegistryResponse> {
    return fetchMcpRegistry(this.wave2Req, optionsOrSignal);
  }
  public probeMcpRegistryServer(
    serverId: string,
    workspaceId?: string | null,
    signal?: AbortSignal,
  ): Promise<ConsoleMcpRegistryProbeResponse> {
    return probeMcpRegistryServer(this.wave2Req, serverId, workspaceId, signal);
  }
  public discoverMcpCandidates(
    workspaceId?: string | null,
    signal?: AbortSignal,
  ): Promise<DiscoveredMcpCandidatesResponse> {
    return fetchDiscoveredMcpCandidates(this.wave2Req, workspaceId, signal);
  }
  public upsertMcpRegistryServer(
    request: UpsertMcpRegistryServerRequest,
    signal?: AbortSignal,
  ): Promise<ConsoleMcpRegistryResponse> {
    return putMcpRegistryServer(this.wave2Req, request, signal);
  }
  public deleteMcpRegistryServer(serverId: string, signal?: AbortSignal): Promise<ConsoleMcpRegistryResponse> {
    return deleteMcpRegistryServer(this.wave2Req, serverId, signal);
  }
  public resolveMcpRoleMount(
    request: ResolveMcpRoleMountRequest,
    signal?: AbortSignal,
  ): Promise<ResolveMcpRoleMountResponse> {
    return postResolveMcpRoleMount(this.wave2Req, request, signal);
  }

  public async getEdgeDispatchedPromptReceipt(
    workspaceId: WorkspaceId,
    dagRunId: DagRunId,
    eventSeq: number,
    signal?: AbortSignal,
  ): Promise<EdgeDispatchedPromptReceipt> {
    return fetchEdgeDispatchedPromptReceipt(
      (method, path, authMode, body, sig) =>
        this.requestJson(method, path, authMode, body, sig),
      workspaceId,
      dagRunId,
      eventSeq,
      signal,
    );
  }

  public async listDagRunEvents(
    workspaceId: WorkspaceId,
    dagRunId: DagRunId,
    params: { readonly afterSeq?: number; readonly limit?: number } = {},
    signal?: AbortSignal,
  ): Promise<DagRunEventsPage> {
    const search = new URLSearchParams();
    if (params.afterSeq !== undefined) {
      search.set('afterSeq', String(params.afterSeq));
    }
    if (params.limit !== undefined) {
      search.set('limit', String(params.limit));
    }
    const qs = search.toString();
    const path = `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}/events${qs.length > 0 ? `?${qs}` : ''}`;
    const raw = await this.requestJson('GET', path, 'orchestration', undefined, signal);
    return scopedEvents(decodeDagRunEventsPage(raw), workspaceId, dagRunId);
  }

  public async postDagRunEvent(
    workspaceId: WorkspaceId,
    dagRunId: DagRunId,
    request: PostDagRunEventRequest,
    signal?: AbortSignal,
  ): Promise<PostDagRunEventResponse> {
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}/events`,
      'orchestration',
      request,
      signal,
    );
    return decodePostDagRunEventResponse(raw);
  }

  public async switchDagRunMemberModel(
    workspaceId: WorkspaceId,
    dagRunId: DagRunId,
    memberId: DagRunMemberId,
    request: SwitchDagRunMemberModelRequest,
    signal?: AbortSignal,
  ): Promise<DagRunModelSwitchResponse> {
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}/members/${memberId}/model-switch`,
      'orchestration',
      request,
      signal,
    );
    return decodeDagRunModelSwitchResponse(raw);
  }

  public async convergeDagRun(
    workspaceId: WorkspaceId,
    dagRunId: DagRunId,
    request: {
      readonly requestId: string;
      readonly convergedCommitOid: string;
      readonly convergedTreeBlake3Hex: string;
      readonly convergedDiffDigestHex: string;
      readonly targetState: 'CANDIDATE_READY' | 'SETTLED' | null;
      readonly stageCandidateOnly: boolean;
    },
    signal?: AbortSignal,
  ): Promise<ConvergeDagRunResponse> {
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}/converge`,
      'orchestration',
      request,
      signal,
    );
    return decodeConvergeDagRunResponse(raw);
  }

  public async settleDagRun(
    workspaceId: WorkspaceId,
    dagRunId: DagRunId,
    requestId: string,
    signal?: AbortSignal,
  ): Promise<ConvergeDagRunResponse> {
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}/settle`,
      'orchestration',
      { requestId },
      signal,
    );
    return decodeConvergeDagRunResponse(raw);
  }

  public async abortDagRun(
    workspaceId: WorkspaceId,
    dagRunId: DagRunId,
    signal?: AbortSignal,
  ): Promise<DagRun> {
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/dag-runs/${dagRunId}/abort`,
      'orchestration',
      {},
      signal,
    );
    return decodeDagRun(raw, 'orchestration.dagRun.abort');
  }

  // --- Mixed BFF Endpoints ---

  public async fetchDagRunOverview(
    workspaceId: WorkspaceId,
    dagRunId: DagRunId,
    scope: {
      readonly workspaceRevision: number;
      readonly locationId: LocationId;
      readonly expectedRevision: number;
      readonly relativeRoot: string;
      readonly runState?: DagRun['state'];
      readonly settledOnly?: boolean;
    },
    signal?: AbortSignal,
  ): Promise<MixedDagRunOverviewResponse> {
    const search = new URLSearchParams({
      forge_request_id: createRequestId(),
      workspace_revision: String(scope.workspaceRevision),
      location_id: scope.locationId,
      expected_revision: String(scope.expectedRevision),
      relative_root: scope.relativeRoot,
    });
    if (scope.runState !== undefined) {
      search.set('run_state', scope.runState);
    }
    if (scope.settledOnly !== undefined) {
      search.set('settled_only', String(scope.settledOnly));
    }
    const raw = await this.requestJson(
      'GET',
      `/mixed/workspaces/${workspaceId}/dag-runs/${dagRunId}/overview?${search.toString()}`,
      'mixed',
      undefined,
      signal,
    );
    return decodeMixedDagRunOverviewResponse(raw);
  }

  public async fetchWorkspaceSkills(
    workspaceId?: WorkspaceId,
    signal?: AbortSignal,
  ): Promise<WorkspaceSkillsResponse> {
    const search = new URLSearchParams();
    if (workspaceId !== undefined) {
      search.set('workspaceId', workspaceId);
    }
    const qs = search.toString();
    const path = `/mixed/workspace-skills${qs.length > 0 ? `?${qs}` : ''}`;
    const authMode = workspaceId !== undefined ? 'mixed-optional-orch' : 'none';
    const raw = await this.requestJson('GET', path, authMode, undefined, signal);
    return decodeWorkspaceSkillsResponse(raw);
  }

  // --- SSE Streams ---

  public async *streamWorkspaceEvents(
    workspaceId: WorkspaceId,
    options: { readonly lastEventId?: string; readonly sessionId?: string } = {},
    signal?: AbortSignal,
  ): AsyncGenerator<OrchestrationSseMessage> {
    const headers: Record<string, string> = {
      Accept: 'text/event-stream',
    };
    const auth = this.getAuthFn();
    if (auth.orchestrationToken !== undefined && auth.orchestrationToken.length > 0) {
      headers.Authorization = `Bearer ${auth.orchestrationToken}`;
    }
    if (options.lastEventId !== undefined) {
      headers['Last-Event-ID'] = options.lastEventId;
    }
    if (options.sessionId !== undefined) {
      headers['X-Orchestration-Session-Id'] = options.sessionId;
    }

    const url = `${this.baseUrl}/orchestrations/workspaces/${workspaceId}/events`;
    const response = await this.performFetch(url, { method: 'GET', headers }, signal);
    if (!response.ok) {
      const errorText = await response.text();
      throw extractGatewayError(response.status, errorText);
    }
    if (response.body === null) {
      throw new GatewayHttpError(response.status, 'EMPTY_STREAM', 'SSE response body was null');
    }
    for await (const frame of readSseFrames(response.body, signal)) {
      yield decodeOrchestrationSseFrame(frame);
    }
  }

  public async *streamSnapshotOutput(
    workspaceId: WorkspaceId,
    snapshotId: SnapshotId,
    filter: ExecutionSnapshotFilterParams,
    signal?: AbortSignal,
  ): AsyncGenerator<OutputStreamFrame> {
    const search = new URLSearchParams({
      goalId: filter.goalId,
      dagRevision: String(filter.dagRevision),
      nodeId: filter.nodeId,
      assignmentId: filter.assignmentId,
      attempt: String(filter.attempt),
    });
    if (filter.fromOffset !== undefined) {
      search.set('fromOffset', String(filter.fromOffset));
    }

    const headers: Record<string, string> = {
      Accept: 'text/event-stream',
    };
    const auth = this.getAuthFn();
    if (auth.orchestrationToken !== undefined && auth.orchestrationToken.length > 0) {
      headers.Authorization = `Bearer ${auth.orchestrationToken}`;
    }

    const url = `${this.baseUrl}/orchestrations/workspaces/${workspaceId}/execution-snapshots/${snapshotId}/output-stream?${search.toString()}`;
    const response = await this.performFetch(url, { method: 'GET', headers }, signal);
    if (!response.ok) {
      const errorText = await response.text();
      throw extractGatewayError(response.status, errorText);
    }
    if (response.body === null) {
      throw new GatewayHttpError(
        response.status,
        'EMPTY_STREAM',
        'Output-stream response body was null',
      );
    }
    for await (const frame of readSseFrames(response.body, signal)) {
      yield decodeOutputStreamFrame(frame);
    }
  }

  public async purgeExecutionSnapshots(
    workspaceId: WorkspaceId,
    request: PurgeExecutionSnapshotsRequest,
    signal?: AbortSignal,
  ): Promise<PurgeExecutionSnapshotsResponse> {
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/execution-snapshots/purge`,
      'orchestration',
      request,
      signal,
    );
    return decodePurgeExecutionSnapshotsResponse(raw);
  }

  // --- Internal Transport ---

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
