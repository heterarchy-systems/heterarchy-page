/**
 * Typed HTTP + SSE client for `heterarchy-gateway` (default `http://127.0.0.1:7979`).
 *
 * Enforces explicit `AbortSignal` ownership, separate Forge vs Orchestration
 * authorization headers on `/mixed/*` routes, and strict `unknown` boundary decoding.
 */

import { AxiosHeaders, type AxiosInstance, type AxiosResponse } from 'axios';
import { parseJsonText, WireDecodeError } from '../../shared/decode';
import {
  createRequestId,
  type GoalId,
  type LocationId,
  type LocationRevision,
  type ProfileId,
  type ProfileRevision,
  type SnapshotId,
  type SwarmMemberId,
  type SwarmRunId,
  type WorkspaceId,
} from '../../shared/ids';
import {
  decodeAddSwarmMemberResponse,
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
  decodeConsoleProjectsResponse,
  decodeCommitDiscussionAdrResponse,
  decodeCreateProfileResponse,
  decodeCreateSwarmRunResponse,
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
  decodeOrganizationGovernanceResponse,
  decodeRetireProfileResponse,
  decodeConvergeSwarmResponse,
  decodeDaemonLogsResponse,
  decodeForgeActivityListEnvelope,
  decodeForgeConvergeSwarmResponse,
  decodeForgeCreateSwarmRunResponse,
  decodeForgeDagProgressResponse,
  decodeForgeDagCurrentEnvelope,
  decodeForgeDagSettleEnvelope,
  decodeForgeGoalListResponse,
  decodeForgeLocationList,
  decodeForgeSettleSwarmResponse,
  decodeForgeWorkspaceList,
  decodeForgeWriterLeaseGetEnvelope,
  decodeHealthzResponse,
  decodeLaunchSwarmRunResponse,
  decodeMcpConnectionsResponse,
  decodeMixedDagGovernanceResponse,
  decodeMixedSwarmOverviewResponse,
  decodeOrchestrationSseFrame,
  decodeOutputStreamFrame,
  decodePostSwarmMessageResponse,
  decodeRegisteredWorkspaceScope,
  decodeSkillPackagesResponse,
  decodeSwarmBoardPage,
  decodeSwarmDispatchReceipt,
  decodeSwarmDriverControlResponse,
  decodeSwarmModelSwitchResponse,
  decodeSwarmRun,
  decodeSwarmRunInspection,
  decodeSwarmRunList,
  decodeSwarmVerdict,
  decodeWorkspaceScopeList,
  decodeWorkspaceSkillsResponse,
} from './decoders';
import { decodeConsoleLaunchSwarmResponse } from './consoleSwarmLaunchDecoders';
import { readSseFrames } from './sseParser';
import {
  decodePendingScheduledRuns,
  decodeScheduledClaim,
  decodeScheduledOccurrence,
  decodeSchedulesResponse,
} from './scheduledDecoders';
import { buildCreateScheduleWireBody } from './scheduledWireHelpers';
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
import { createGatewayAxiosInstance } from './gatewayTransport';
import {
  decodeModelCatalogResponse,
  type ModelCatalogConfig,
} from '../config/modelCatalogDecode';
import type {
  AgentProfile,
  AddSwarmMemberRequest,
  BatchDeleteConsoleProjectsResponse,
  BrokerSettingsRequest,
  BrokerSettingsResponse,
  CliSettingsResponse,
  CliQuotasResponse,
  CliToolKey,
  CastElectionVoteRequest,
  CastProposalVoteRequest,
  CommitDiscussionAdrRequest,
  CommitDiscussionAdrResponse,
  ConsoleChatDeleteResponse,
  ConsoleChatLiveEvent,
  ConsoleChatRequest,
  ConsoleChatResponse,
  ConsoleItemMetaListResponse,
  ConsoleLaunchSwarmRequest,
  ConsoleLaunchSwarmResponse,
  ConsoleMediaUploadItemRequest,
  ConsoleMediaUploadResponse,
  ConsoleNotificationItem,
  ConsoleNotificationListResponse,
  ConsoleNotificationMutationResponse,
  ConsoleNotificationPubSubEvent,
  ConsoleProjectsResponse,
  CreateDiscussionAdrDraftRequest,
  CreateDiscussionCompactionRequest,
  CreateDiscussionSessionRequest,
  PublishConsoleNotificationRequest,
  UpsertConsoleItemMetaRequest,
  UpsertConsoleProjectRequest,
  CreateGovernanceProposalRequest,
  CreateGovernanceTeamRequest,
  CreateProfileRequest,
  CreateProfileResponse,
  CreateSwarmRunRequest,
  CreateSwarmRunResponse,
  DispatchSwarmTurnRequest,
  OAuthMcpStatusResponse,
  OrganizationGovernanceResponse,
  RetireProfileResponse,
  StartGovernanceElectionRequest,
  ConvergeSwarmResponse,
  CreateScheduleRequest,
ScheduledClaimResponse,
ScheduledOccurrence,
ScheduledOccurrenceReportRequest,
ScheduledPendingRunsResponse,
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
  ForgeConvergeSwarmRequest,
  ForgeConvergeSwarmResponse,
  ForgeCreateSwarmRunRequest,
  ForgeCreateSwarmRunResponse,
  ForgeDagCurrentResult,
  ForgeDagSettleRequestPayload,
  ForgeDagSettleResult,
  ForgeDashboardScope,
  ForgeGoalListRequest,
  ForgeGoalListResponse,
  ForgeLocationEntry,
  ForgeSettleSwarmRequest,
  ForgeSettleSwarmResponse,
  ForgeWorkspaceEntry,
  ForgeWorkspaceScope,
  ForgeDispatchSwarmTurnRequest,
  ForgeWriterLeaseGetRequest,
  ForgeWriterLeaseGetResult,
  HealthzResponse,
  LaunchSwarmRunRequest,
  LaunchSwarmRunResponse,
  McpConnectionsResponse,
  MixedDagGovernanceResponse,
  MixedSwarmOverviewResponse,
  OrchestrationSseMessage,
  OutputStreamFrame,
  PauseSwarmRunRequest,
  PostSwarmMessageRequest,
  PostSwarmMessageResponse,
  RegisterWorkspaceScopeRequest,
  RegisteredWorkspaceScope,
  RecordSwarmVerdictRequest,
  ResumeSwarmRunRequest,
  SchedulesResponse,
  SkillPackagesResponse,
  SwarmBoardPage,
  SwarmDispatchTurnResponse,
  SwarmDriverControlResponse,
  SwarmMember,
  SwarmModelSwitchResponse,
  SwarmRun,
  SwarmRunInspection,
  SwarmVerdict,
  SwitchSwarmMemberModelRequest,
  UpdateDiscussionSessionRequest,
  UpsertMcpConnectionRequest,
  UpsertSkillPackageRequest,
  WorkspaceSkillsResponse,
} from './types';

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

  public async fetchMcpConnections(signal?: AbortSignal): Promise<McpConnectionsResponse> {
    const raw = await this.requestJson(
      'GET',
      '/diagnostics/console/mcp-connections',
      'none',
      undefined,
      signal,
    );
    return decodeMcpConnectionsResponse(raw);
  }

  public async upsertMcpConnection(
    request: UpsertMcpConnectionRequest,
    signal?: AbortSignal,
  ): Promise<McpConnectionsResponse> {
    const wireBody = {
      id: request.id,
      name: request.name,
      description: request.description,
      transport: request.transport,
      endpoint: request.endpoint,
      auth_kind: request.authKind,
      target: request.target,
    };
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/mcp-connections',
      'none',
      wireBody,
      signal,
    );
    return decodeMcpConnectionsResponse(raw);
  }

  public async fetchSkillPackages(signal?: AbortSignal): Promise<SkillPackagesResponse> {
    const raw = await this.requestJson(
      'GET',
      '/diagnostics/console/skill-packages',
      'none',
      undefined,
      signal,
    );
    return decodeSkillPackagesResponse(raw);
  }

  public async upsertSkillPackage(
    request: UpsertSkillPackageRequest,
    signal?: AbortSignal,
  ): Promise<SkillPackagesResponse> {
    const wireBody = {
      package_id: request.packageId,
      display_name: request.displayName,
      description: request.description,
      skill_ids: request.skillIds,
    };
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/skill-packages',
      'none',
      wireBody,
      signal,
    );
    return decodeSkillPackagesResponse(raw);
  }

  public async deleteSkillPackage(
    packageId: string,
    signal?: AbortSignal,
  ): Promise<SkillPackagesResponse> {
    const raw = await this.requestJson(
      'DELETE',
      `/diagnostics/console/skill-packages/${encodeURIComponent(packageId)}`,
      'none',
      undefined,
      signal,
    );
    return decodeSkillPackagesResponse(raw);
  }

  public async fetchSchedules(signal?: AbortSignal): Promise<SchedulesResponse> {
    const raw = await this.requestJson(
      'GET',
      '/diagnostics/console/schedules',
      'none',
      undefined,
      signal,
    );
 return decodeSchedulesResponse(raw);
  }

  public async createSchedule(
    request: CreateScheduleRequest,
    signal?: AbortSignal,
  ): Promise<SchedulesResponse> {
const wireBody = buildCreateScheduleWireBody(request);
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/schedules',
      'none',
      wireBody,
      signal,
    );
    return decodeSchedulesResponse(raw);
  }

  public async toggleSchedule(
    scheduleId: string,
    enabled: boolean,
    signal?: AbortSignal,
  ): Promise<SchedulesResponse> {
    const raw = await this.requestJson(
      'PATCH',
      `/diagnostics/console/schedules/${encodeURIComponent(scheduleId)}`,
      'none',
      { enabled },
      signal,
    );
    return decodeSchedulesResponse(raw);
  }

  public async runScheduleNow(
    scheduleId: string,
requestId: string,
    signal?: AbortSignal,
  ): Promise<SchedulesResponse> {
    const raw = await this.requestJson(
      'POST',
      `/diagnostics/console/schedules/${encodeURIComponent(scheduleId)}/run-now`,
      'none',
{ request_id: requestId },
      signal,
    );
    return decodeSchedulesResponse(raw);
  }

public async fetchPendingScheduledRuns(
signal?: AbortSignal,
): Promise<ScheduledPendingRunsResponse> {
const raw = await this.requestJson(
'GET',
'/diagnostics/console/schedule-runs/pending',
'none',
undefined,
signal,
);
return decodePendingScheduledRuns(raw);
}

public async claimScheduledRun(
occurrenceId: string,
executorId: string,
signal?: AbortSignal,
): Promise<ScheduledClaimResponse> {
const raw = await this.requestJson(
'POST',
`/diagnostics/console/schedule-runs/${encodeURIComponent(occurrenceId)}/claim`,
'none',
{ executor_id: executorId },
signal,
);
return decodeScheduledClaim(raw);
}

public async reportScheduledRun(
occurrenceId: string,
request: ScheduledOccurrenceReportRequest,
signal?: AbortSignal,
): Promise<ScheduledOccurrence> {
const raw = await this.requestJson(
'POST',
`/diagnostics/console/schedule-runs/${encodeURIComponent(occurrenceId)}/report`,
'none',
{
claim_token: request.claimToken,
status: request.status,
execution_id: request.executionId,
error: request.error,
},
signal,
);
return decodeScheduledOccurrence(raw);
}

  public async deleteSchedule(
    scheduleId: string,
    signal?: AbortSignal,
  ): Promise<SchedulesResponse> {
    const raw = await this.requestJson(
      'DELETE',
      `/diagnostics/console/schedules/${encodeURIComponent(scheduleId)}`,
      'none',
      undefined,
      signal,
    );
    return decodeSchedulesResponse(raw);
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
  ): Promise<BatchDeleteConsoleProjectsResponse> {
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/projects/batch-delete',
      'none',
      { project_ids: projectIds },
      signal,
    );
    return decodeBatchDeleteConsoleProjectsResponse(raw);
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
    return decodeEnsureConsoleProjectScopeResponse(raw);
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

  // --- Organization & Governance ---

  public async getGovernance(
    workspaceId: string,
    signal?: AbortSignal,
  ): Promise<OrganizationGovernanceResponse> {
    const raw = await this.requestJson(
      'GET',
      `/diagnostics/console/governance?workspace_id=${encodeURIComponent(workspaceId)}`,
      'none',
      undefined,
      signal,
    );
    return decodeOrganizationGovernanceResponse(raw);
  }

  public async createGovernanceTeam(
    request: CreateGovernanceTeamRequest,
    signal?: AbortSignal,
  ): Promise<OrganizationGovernanceResponse> {
    const wireBody = {
      workspace_id: request.workspaceId,
      name: request.name,
      mission: request.mission,
      auto_form_threshold_n: request.autoFormThresholdN,
      orchestration_agent_name: request.orchestrationAgentName,
      ...(request.orchestratorModel !== undefined
        ? { orchestrator_model: request.orchestratorModel }
        : {}),
      member_specs: request.memberSpecs.map((spec) => ({
        agent_id: spec.agentId,
        display_name: spec.displayName,
        model: spec.model,
        role: spec.role === 'LEADER_CANDIDATE' ? 'LEADER' : spec.role,
        tenure_minutes: spec.tenureMinutes,
        performance_pct: spec.performancePct,
      })),
      trigger_leader_election: request.triggerLeaderElection,
      ...(request.excludedModels !== undefined
        ? { excluded_models: request.excludedModels }
        : {}),
    };
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/governance/teams',
      'none',
      wireBody,
      signal,
    );
    return decodeOrganizationGovernanceResponse(raw);
  }

  public async deleteGovernanceTeam(
    workspaceId: string,
    teamId: string,
    signal?: AbortSignal,
  ): Promise<OrganizationGovernanceResponse> {
    const raw = await this.requestJson(
      'DELETE',
      `/diagnostics/console/governance/teams/${encodeURIComponent(teamId)}?workspace_id=${encodeURIComponent(workspaceId)}`,
      'none',
      undefined,
      signal,
    );
    return decodeOrganizationGovernanceResponse(raw);
  }

  public async startGovernanceElection(
    request: StartGovernanceElectionRequest,
    signal?: AbortSignal,
  ): Promise<OrganizationGovernanceResponse> {
    const wireBody = {
      workspace_id: request.workspaceId,
      team_id: request.teamId,
      candidate_ids: request.candidateIds,
    };
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/governance/elections',
      'none',
      wireBody,
      signal,
    );
    return decodeOrganizationGovernanceResponse(raw);
  }

  public async castElectionVote(
    electionId: string,
    request: CastElectionVoteRequest,
    signal?: AbortSignal,
  ): Promise<OrganizationGovernanceResponse> {
    const wireBody = {
      workspace_id: request.workspaceId,
      voter_id: request.voterId,
      voter_name: request.voterName,
      candidate_id: request.candidateId,
      choice: request.choice,
      rationale: request.rationale,
    };
    const raw = await this.requestJson(
      'POST',
      `/diagnostics/console/governance/elections/${encodeURIComponent(electionId)}/vote`,
      'none',
      wireBody,
      signal,
    );
    return decodeOrganizationGovernanceResponse(raw);
  }

  public async autoSimulateElection(
    workspaceId: string,
    electionId: string,
    signal?: AbortSignal,
  ): Promise<OrganizationGovernanceResponse> {
    const raw = await this.requestJson(
      'POST',
      `/diagnostics/console/governance/elections/${encodeURIComponent(electionId)}/auto-simulate`,
      'none',
      { workspace_id: workspaceId },
      signal,
    );
    return decodeOrganizationGovernanceResponse(raw);
  }

  public async createGovernanceProposal(
    request: CreateGovernanceProposalRequest,
    signal?: AbortSignal,
  ): Promise<OrganizationGovernanceResponse> {
    const wireBody = {
      workspace_id: request.workspaceId,
      team_id: request.teamId,
      title: request.title,
      description: request.description,
      category: request.category,
      quorum_required: request.quorumRequired,
    };
    const raw = await this.requestJson(
      'POST',
      '/diagnostics/console/governance/proposals',
      'none',
      wireBody,
      signal,
    );
    return decodeOrganizationGovernanceResponse(raw);
  }

  public async castProposalVote(
    proposalId: string,
    request: CastProposalVoteRequest,
    signal?: AbortSignal,
  ): Promise<OrganizationGovernanceResponse> {
    const wireBody = {
      workspace_id: request.workspaceId,
      voter_id: request.voterId,
      voter_name: request.voterName,
      verdict: request.verdict,
      rationale: request.rationale,
    };
    const raw = await this.requestJson(
      'POST',
      `/diagnostics/console/governance/proposals/${encodeURIComponent(proposalId)}/vote`,
      'none',
      wireBody,
      signal,
    );
    return decodeOrganizationGovernanceResponse(raw);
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
      {
        title: request.title,
        body: request.body,
        category: request.category ?? 'system',
        tone: request.tone ?? 'info',
        nativeDelivered: request.nativeDelivered ?? false,
        targetSessionId: request.targetSessionId ?? null,
        ...(request.targetTurnSeq !== undefined ? { targetTurnSeq: request.targetTurnSeq } : {}),
        ...(request.epochNumber !== undefined ? { epochNumber: request.epochNumber } : {}),
        ...(request.dedupeKey !== undefined ? { dedupeKey: request.dedupeKey } : {}),
      },
      signal,
    );
    return decodeConsoleNotificationItem(raw);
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
      op: 'location.list',
      payload: {},
    };
    const raw = await this.requestJson('POST', '/forges/locations/list', 'forge', body, signal);
    return decodeForgeLocationList(raw);
  }

  public async listForgeWorkspaces(
    locationId: LocationId,
    expectedRevision: LocationRevision,
    signal?: AbortSignal,
  ): Promise<readonly ForgeWorkspaceEntry[]> {
    const body = {
      forge_api: 1,
      request_id: createRequestId(),
      op: 'workspace.list',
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
      op: 'activity.list',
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
      op: 'writer_lease.get',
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

  // --- Orchestration Native Swarm Endpoints ---

  public async createSwarmRun(
    workspaceId: WorkspaceId,
    request: CreateSwarmRunRequest,
    signal?: AbortSignal,
  ): Promise<CreateSwarmRunResponse> {
    if (request.scope !== null && request.scope.workspaceId !== workspaceId) {
      throw new WireDecodeError(
        'orchestration.swarm.create.scope.workspaceId',
        'does not match the requested Workspace path',
      );
    }
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/swarms`,
      'orchestration',
      request,
      signal,
    );
    return decodeCreateSwarmRunResponse(raw, workspaceId);
  }

  public async forgeCreateSwarmRun(
    workspaceId: WorkspaceId,
    request: ForgeCreateSwarmRunRequest,
    signal?: AbortSignal,
  ): Promise<ForgeCreateSwarmRunResponse> {
    if (request.scope.workspaceId !== workspaceId) {
      throw new WireDecodeError('orchestration.swarm.forgeCreate.scope.workspaceId', 'does not match the requested Workspace path');
    }
    const raw = await this.requestJson('POST', `/orchestrations/workspaces/${workspaceId}/swarms/forge-create`, 'orchestration', request, signal);
    return decodeForgeCreateSwarmRunResponse(raw, workspaceId);
  }

  public async launchConsoleSwarmRun(
    workspaceId: WorkspaceId,
    request: ConsoleLaunchSwarmRequest,
    signal?: AbortSignal,
  ): Promise<ConsoleLaunchSwarmResponse> {
    if (request.scope.workspace_id !== workspaceId) {
      throw new WireDecodeError('console.swarm.launch.scope.workspace_id', 'does not match the requested Workspace path');
    }
    const raw = await this.requestJson('POST', `/diagnostics/console/workspaces/${workspaceId}/swarms/launch`, 'none', request, signal);
    return decodeConsoleLaunchSwarmResponse(raw, workspaceId);
  }

  public async launchSwarmRun(
    workspaceId: WorkspaceId,
    request: LaunchSwarmRunRequest,
    signal?: AbortSignal,
  ): Promise<LaunchSwarmRunResponse> {
    if (request.scope !== undefined && request.scope.workspaceId !== workspaceId) {
      throw new WireDecodeError('orchestration.swarm.launch.scope.workspaceId', 'does not match the requested Workspace path');
    }
    const raw = await this.requestJson('POST', `/orchestrations/workspaces/${workspaceId}/swarms/launch`, 'orchestration', request, signal);
    return decodeLaunchSwarmRunResponse(raw, workspaceId);
  }

  public async pauseSwarmRun(
    workspaceId: WorkspaceId,
    swarmRunId: SwarmRunId,
    request: PauseSwarmRunRequest = {},
    signal?: AbortSignal,
  ): Promise<SwarmDriverControlResponse> {
    const raw = await this.requestJson('POST', `/orchestrations/workspaces/${workspaceId}/swarms/${swarmRunId}/pause`, 'orchestration', request, signal);
    return decodeSwarmDriverControlResponse(raw, { workspaceId, swarmRunId, path: 'orchestration.swarm.pause' });
  }

  public async resumeSwarmRun(
    workspaceId: WorkspaceId,
    swarmRunId: SwarmRunId,
    request: ResumeSwarmRunRequest,
    signal?: AbortSignal,
  ): Promise<SwarmDriverControlResponse> {
    const raw = await this.requestJson('POST', `/orchestrations/workspaces/${workspaceId}/swarms/${swarmRunId}/resume`, 'orchestration', request, signal);
    return decodeSwarmDriverControlResponse(raw, { workspaceId, swarmRunId, path: 'orchestration.swarm.resume' });
  }

  public async addSwarmMember(
    workspaceId: WorkspaceId,
    swarmRunId: SwarmRunId,
    request: AddSwarmMemberRequest,
    signal?: AbortSignal,
  ): Promise<SwarmMember> {
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/swarms/${swarmRunId}/members`,
      'orchestration',
      request,
      signal,
    );
    return decodeAddSwarmMemberResponse(raw, {
      workspaceId,
      swarmRunId,
      memberId: request.memberId,
    });
  }

  public async dispatchSwarmTurn(
    workspaceId: WorkspaceId,
    swarmRunId: SwarmRunId,
    memberId: SwarmMemberId,
    request: DispatchSwarmTurnRequest,
    signal?: AbortSignal,
  ): Promise<SwarmDispatchTurnResponse> {
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/swarms/${swarmRunId}/members/${memberId}/turns/dispatch`,
      'orchestration',
      request,
      signal,
    );
    return decodeSwarmDispatchReceipt(raw, {
      workspaceId,
      swarmRunId,
      memberId,
      snapshotId: request.snapshotId,
      activityId: request.activityId,
    });
  }

  public async dispatchForgeSwarmTurn(
    workspaceId: WorkspaceId,
    swarmRunId: SwarmRunId,
    memberId: SwarmMemberId,
    request: ForgeDispatchSwarmTurnRequest,
    signal?: AbortSignal,
  ): Promise<SwarmDispatchTurnResponse> {
    if (request.scope.workspace_id !== workspaceId) {
      throw new WireDecodeError(
        'mixed.swarm.forgeDispatch.scope.workspace_id',
        'does not match the requested Workspace path',
      );
    }
    const raw = await this.requestJson(
      'POST',
      `/mixed/workspaces/${workspaceId}/swarms/${swarmRunId}/members/${memberId}/forge-dispatch`,
      'mixed',
      request,
      signal,
    );
    return decodeSwarmDispatchReceipt(raw, {
      workspaceId,
      swarmRunId,
      memberId,
      snapshotId: request.snapshotId,
      activityId: null,
    });
  }

  public async listSwarmRuns(
    workspaceId: WorkspaceId,
    limit?: number,
    signal?: AbortSignal,
  ): Promise<readonly SwarmRun[]> {
    const query = limit !== undefined ? `?limit=${String(limit)}` : '';
    const raw = await this.requestJson(
      'GET',
      `/orchestrations/workspaces/${workspaceId}/swarms${query}`,
      'orchestration',
      undefined,
      signal,
    );
    return decodeSwarmRunList(raw);
  }

  public async inspectSwarmRun(
    workspaceId: WorkspaceId,
    swarmRunId: SwarmRunId,
    signal?: AbortSignal,
  ): Promise<SwarmRunInspection> {
    const raw = await this.requestJson(
      'GET',
      `/orchestrations/workspaces/${workspaceId}/swarms/${swarmRunId}`,
      'orchestration',
      undefined,
      signal,
    );
    return decodeSwarmRunInspection(raw);
  }

  public async listSwarmMessages(
    workspaceId: WorkspaceId,
    swarmRunId: SwarmRunId,
    params: { readonly sinceSequence?: number; readonly channelId?: string; readonly limit?: number } = {},
    signal?: AbortSignal,
  ): Promise<SwarmBoardPage> {
    const search = new URLSearchParams();
    if (params.sinceSequence !== undefined) {
      search.set('sinceSequence', String(params.sinceSequence));
    }
    if (params.channelId !== undefined) {
      search.set('channelId', params.channelId);
    }
    if (params.limit !== undefined) {
      search.set('limit', String(params.limit));
    }
    const qs = search.toString();
    const path = `/orchestrations/workspaces/${workspaceId}/swarms/${swarmRunId}/messages${qs.length > 0 ? `?${qs}` : ''}`;
    const raw = await this.requestJson('GET', path, 'orchestration', undefined, signal);
    return decodeSwarmBoardPage(raw);
  }

  public async postSwarmMessage(
    workspaceId: WorkspaceId,
    swarmRunId: SwarmRunId,
    request: PostSwarmMessageRequest,
    signal?: AbortSignal,
  ): Promise<PostSwarmMessageResponse> {
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/swarms/${swarmRunId}/messages`,
      'orchestration',
      request,
      signal,
    );
    return decodePostSwarmMessageResponse(raw);
  }

  public async switchSwarmMemberModel(
    workspaceId: WorkspaceId,
    swarmRunId: SwarmRunId,
    memberId: SwarmMemberId,
    request: SwitchSwarmMemberModelRequest,
    signal?: AbortSignal,
  ): Promise<SwarmModelSwitchResponse> {
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/swarms/${swarmRunId}/members/${memberId}/model-switch`,
      'orchestration',
      request,
      signal,
    );
    return decodeSwarmModelSwitchResponse(raw);
  }

  public async recordSwarmVerdict(
    workspaceId: WorkspaceId,
    swarmRunId: SwarmRunId,
    request: RecordSwarmVerdictRequest,
    signal?: AbortSignal,
  ): Promise<SwarmVerdict> {
    const raw = await this.requestJson('POST', `/orchestrations/workspaces/${workspaceId}/swarms/${swarmRunId}/verdicts`, 'orchestration', request, signal);
    return decodeSwarmVerdict(raw, 'orchestration.swarm.recordVerdict');
  }

  public async convergeSwarmRun(
    workspaceId: WorkspaceId,
    swarmRunId: SwarmRunId,
    request: {
      readonly requestId: string;
      readonly convergedCommitOid: string;
      readonly convergedTreeBlake3Hex: string;
      readonly convergedDiffDigestHex: string;
      readonly targetState: 'CANDIDATE_READY' | 'SETTLED' | null;
      readonly stageCandidateOnly: boolean;
    },
    signal?: AbortSignal,
  ): Promise<ConvergeSwarmResponse> {
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/swarms/${swarmRunId}/converge`,
      'orchestration',
      request,
      signal,
    );
    return decodeConvergeSwarmResponse(raw);
  }

  public async settleSwarmRun(
    workspaceId: WorkspaceId,
    swarmRunId: SwarmRunId,
    requestId: string,
    signal?: AbortSignal,
  ): Promise<ConvergeSwarmResponse> {
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/swarms/${swarmRunId}/settle`,
      'orchestration',
      { requestId },
      signal,
    );
    return decodeConvergeSwarmResponse(raw);
  }

  public async abortSwarmRun(
    workspaceId: WorkspaceId,
    swarmRunId: SwarmRunId,
    signal?: AbortSignal,
  ): Promise<SwarmRun> {
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/swarms/${swarmRunId}/abort`,
      'orchestration',
      {},
      signal,
    );
    return decodeSwarmRun(raw, 'orchestration.swarm.abort');
  }

  public async forgeConvergeSwarmRun(
    workspaceId: WorkspaceId,
    swarmRunId: SwarmRunId,
    request: ForgeConvergeSwarmRequest,
    signal?: AbortSignal,
  ): Promise<ForgeConvergeSwarmResponse> {
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/swarms/${swarmRunId}/forge-converge`,
      'orchestration',
      request,
      signal,
    );
    return decodeForgeConvergeSwarmResponse(raw);
  }

  public async forgeSettleSwarmRun(
    workspaceId: WorkspaceId,
    swarmRunId: SwarmRunId,
    request: ForgeSettleSwarmRequest,
    signal?: AbortSignal,
  ): Promise<ForgeSettleSwarmResponse> {
    const raw = await this.requestJson(
      'POST',
      `/orchestrations/workspaces/${workspaceId}/swarms/${swarmRunId}/forge-settle`,
      'orchestration',
      request,
      signal,
    );
    return decodeForgeSettleSwarmResponse(raw);
  }

  // --- Mixed BFF Endpoints ---

  public async fetchDagGovernanceOverview(
    workspaceId: WorkspaceId,
    scope: ForgeWorkspaceScope,
    goalId: GoalId,
    dagRevision: number,
    signal?: AbortSignal,
  ): Promise<MixedDagGovernanceResponse> {
    const body = {
      forge_request: {
        forge_api: 1,
        request_id: createRequestId(),
        op: 'dag.read_current',
        payload: {
          scope,
          goal_id: goalId,
        },
      },
      governance_query: {
        goalId,
        dagRevision,
      },
    };
    const raw = await this.requestJson(
      'POST',
      `/mixed/workspaces/${workspaceId}/dags/governance-overview`,
      'mixed',
      body,
      signal,
    );
    return decodeMixedDagGovernanceResponse(raw);
  }

  public async fetchSwarmOverview(
    workspaceId: WorkspaceId,
    swarmRunId: SwarmRunId,
    scope: {
      readonly workspaceRevision: number;
      readonly locationId: LocationId;
      readonly expectedRevision: number;
      readonly relativeRoot: string;
      readonly runState?: 'ACTIVE' | 'CONVERGING' | 'CANDIDATE_READY' | 'SETTLED' | 'ABORTED';
      readonly settledOnly?: boolean;
    },
    signal?: AbortSignal,
  ): Promise<MixedSwarmOverviewResponse> {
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
      `/mixed/workspaces/${workspaceId}/swarms/${swarmRunId}/overview?${search.toString()}`,
      'mixed',
      undefined,
      signal,
    );
    return decodeMixedSwarmOverviewResponse(raw);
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

  private buildHeaders(
    authMode: 'none' | 'forge' | 'orchestration' | 'mixed' | 'mixed-optional-orch',
    hasBody: boolean,
  ): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (hasBody) {
      headers['Content-Type'] = 'application/json';
    }
    const auth = this.getAuthFn();
    if (authMode === 'forge' && auth.forgeToken !== undefined && auth.forgeToken.length > 0) {
      headers.Authorization = `Bearer ${auth.forgeToken}`;
    } else if (
      authMode === 'orchestration' &&
      auth.orchestrationToken !== undefined &&
      auth.orchestrationToken.length > 0
    ) {
      headers.Authorization = `Bearer ${auth.orchestrationToken}`;
    } else if (authMode === 'mixed' || authMode === 'mixed-optional-orch') {
      if (auth.forgeToken !== undefined && auth.forgeToken.length > 0) {
        headers['X-Forge-Authorization'] = `Bearer ${auth.forgeToken}`;
      }
      if (
        authMode === 'mixed' &&
        auth.orchestrationToken !== undefined &&
        auth.orchestrationToken.length > 0
      ) {
        headers['X-Orchestration-Authorization'] = `Bearer ${auth.orchestrationToken}`;
      }
    }
    return headers;
  }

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
    authMode: 'none' | 'forge' | 'orchestration' | 'mixed' | 'mixed-optional-orch',
    body: unknown,
    signal?: AbortSignal,
  ): Promise<unknown> {
    const hasBody = body !== undefined;
    const headers = this.buildHeaders(authMode, hasBody);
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
