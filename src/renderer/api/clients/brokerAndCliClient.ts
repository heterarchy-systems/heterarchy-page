// Domain client (brokerAndCliClient) — split from src/renderer/api/gatewayClient.ts.

import { createRequestId } from '../../../shared/ids';
import { decodeBrokerSettingsResponse, decodeCliQuotasResponse, decodeCliSettingsResponse, decodeCreateProfileResponse, decodeOAuthMcpStatusResponse, decodeRetireProfileResponse, decodeTurnLimitsResponse, decodeUpdateProfileConfigResponse } from '../decoders';
import { buildUpdateProfileConfigWireBody } from '../profileDecoders';
import { buildUpdateRuntimeSettingsWireBody, decodeConsoleRuntimeSettingsResponse } from '../runtimeSettingsHelpers';
import { deleteMcpRegistryServer as deleteMcpRegistryServerWire, fetchConsoleSystemHealth, fetchDiscoveredMcpCandidates, fetchMcpCliSyncStatus as fetchMcpCliSyncStatusWire, fetchMcpRegistry, fetchPendingMemoryAdmissions, postAutopilotPreflightCoverage, postConsoleDoctorRun, postDecideMemoryAdmission, postResolveMcpRoleMount, preflightMcpRegistry as preflightMcpRegistryWire, probeMcpRegistryServer as probeMcpRegistryServerWire, putMcpRegistryServer, syncMcpRegistryServerPins as syncMcpRegistryServerPinsWire, syncMcpServerCliTargets as syncMcpServerCliTargetsWire } from '../wave2ConsoleClient';
import type { ProfileId, ProfileRevision } from '../../../shared/ids';
import type { ConsoleRuntimeSettingsResponse, UpdateConsoleRuntimeSettingsRequest } from '../runtimeSettingsHelpers';
import type { BrokerSettingsRequest, BrokerSettingsResponse, CliQuotasResponse, CliSettingsResponse, CliToolKey, CreateProfileRequest, CreateProfileResponse, McpCliSyncOverviewResponse, McpRegistryPreflightResponse, OAuthMcpStatusResponse, PreflightMcpRegistryRequest, RetireProfileResponse, SyncMcpServerCliTargetsRequest, TurnLimitsResponse, UpdateProfileConfigRequest, UpdateProfileConfigResponse } from '../types';
import type { ListMcpRegistryOptions } from '../wave2ConsoleClient';
import type { AutopilotPreflightCoverageRequest, AutopilotPreflightCoverageResponse, ConsoleDoctorActionRequest, ConsoleDoctorReceiptResponse, ConsoleMcpRegistryProbeResponse, ConsoleMcpRegistryResponse, ConsoleSystemHealthResponse, DagMemoryAdmissionReceipt, DecideDeferredMemoryRequest, DiscoveredMcpCandidatesResponse, PendingMemoryAdmissionsResponse, ResolveMcpRoleMountRequest, ResolveMcpRoleMountResponse, UpsertMcpRegistryServerRequest } from '../wave2ConsoleTypes';
import type { GatewayClientContext } from './clientContext';

export async function createProfile(ctx: GatewayClientContext, request: CreateProfileRequest, signal?: AbortSignal): Promise<CreateProfileResponse> {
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
    const raw = await ctx.requestJson(
      'POST',
      '/orchestrations/profiles',
      body,
      signal,
    );
    return decodeCreateProfileResponse(raw);
  }

export async function retireProfile(ctx: GatewayClientContext, profileId: ProfileId, expectedRevision: ProfileRevision, signal?: AbortSignal): Promise<RetireProfileResponse> {
    const body = { requestId: createRequestId(), expectedRevision };
    const raw = await ctx.requestJson(
      'POST',
      `/orchestrations/profiles/${profileId}/retire`,
      body,
      signal,
    );
    return decodeRetireProfileResponse(raw);
  }

export async function updateAgentProfile(ctx: GatewayClientContext, profileId: ProfileId, request: UpdateProfileConfigRequest, signal?: AbortSignal): Promise<UpdateProfileConfigResponse> {
    const body = buildUpdateProfileConfigWireBody(createRequestId(), request);
    const raw = await ctx.requestJson('PUT', `/orchestrations/profiles/${profileId}/configuration`, body, signal);
    return decodeUpdateProfileConfigResponse(raw);
  }

export async function getBrokerSettings(ctx: GatewayClientContext, signal?: AbortSignal): Promise<BrokerSettingsResponse> {
    const raw = await ctx.requestJson('GET', '/diagnostics/console/broker', undefined, signal);
    return decodeBrokerSettingsResponse(raw);
  }

export async function probeBroker(ctx: GatewayClientContext, signal?: AbortSignal): Promise<BrokerSettingsResponse> {
    const raw = await ctx.requestJson(
      'POST',
      '/diagnostics/console/broker/probe',
      {},
      signal,
    );
    return decodeBrokerSettingsResponse(raw);
  }

export async function recoverBrokerOwner(ctx: GatewayClientContext, signal?: AbortSignal): Promise<BrokerSettingsResponse> {
    const raw = await ctx.requestJson(
      'POST',
      '/diagnostics/console/broker/recover-owner',
      {},
      signal,
    );
    return decodeBrokerSettingsResponse(raw);
  }

export async function saveBrokerSettings(ctx: GatewayClientContext, request: BrokerSettingsRequest, signal?: AbortSignal): Promise<BrokerSettingsResponse> {
    const wireBody = {
      mode: request.mode === 'single' ? 'single_node' : 'cluster',
      broker_address: request.brokerAddress,
      operations_address: request.operationsAddress,
      cluster_nodes: request.clusterNodes.map((node) => {
        const digits = node.nodeId.replace(/\D+/g, '');
        const parsedId = digits.length > 0 ? Number.parseInt(digits, 10) : Number.NaN;
        if (!Number.isSafeInteger(parsedId) || parsedId <= 0) {
          throw new RangeError(`Invalid cluster nodeId "${node.nodeId}": expected positive integer identifier`);
        }
        return {
          node_id: parsedId,
          broker_address: node.brokerAddress,
          operations_address: node.operationsAddress,
        };
      }),
      tls_enabled: request.tlsEnabled,
      quorum_size: request.quorumSize,
      fencing_epoch: request.fencingEpoch,
    };
    const raw = await ctx.requestJson('POST', '/diagnostics/console/broker', wireBody, signal);
    return decodeBrokerSettingsResponse(raw);
  }

export async function getCliSettings(ctx: GatewayClientContext, signal?: AbortSignal): Promise<CliSettingsResponse> {
    const raw = await ctx.requestJson('GET', '/diagnostics/console/cli', undefined, signal);
    return decodeCliSettingsResponse(raw);
  }

export async function getCliQuotas(ctx: GatewayClientContext, signal: AbortSignal): Promise<CliQuotasResponse> {
    const raw = await ctx.requestJson('GET', '/diagnostics/console/cli/quotas', undefined, signal);
    return decodeCliQuotasResponse(raw);
  }

export async function saveCliPath(ctx: GatewayClientContext, tool: CliToolKey, path: string | null, signal?: AbortSignal): Promise<CliSettingsResponse> {
    const raw = await ctx.requestJson(
      'POST',
      '/diagnostics/console/cli/path',
      { tool, path },
      signal,
    );
    return decodeCliSettingsResponse(raw);
  }

export async function updateCliEnabled(ctx: GatewayClientContext, tool: CliToolKey, enabled: boolean, signal?: AbortSignal): Promise<CliSettingsResponse> {
    const raw = await ctx.requestJson(
      'POST',
      '/diagnostics/console/cli/enabled',
      { tool, enabled },
      signal,
    );
    return decodeCliSettingsResponse(raw);
  }

export async function getOAuthMcpStatus(ctx: GatewayClientContext, signal?: AbortSignal): Promise<OAuthMcpStatusResponse> {
    const raw = await ctx.requestJson(
      'GET',
      '/diagnostics/console/oauth-mcp-status',
      undefined,
      signal,
    );
    return decodeOAuthMcpStatusResponse(raw);
  }

export async function getRuntimeSettings(ctx: GatewayClientContext, signal?: AbortSignal): Promise<ConsoleRuntimeSettingsResponse> {
    const raw = await ctx.requestJson(
      'GET',
      '/diagnostics/console/runtime-settings',
      undefined,
      signal,
    );
    return decodeConsoleRuntimeSettingsResponse(raw);
  }

export async function updateRuntimeSettings(ctx: GatewayClientContext, request: UpdateConsoleRuntimeSettingsRequest, signal?: AbortSignal): Promise<ConsoleRuntimeSettingsResponse> {
    const raw = await ctx.requestJson(
      'PUT',
      '/diagnostics/console/runtime-settings',
      buildUpdateRuntimeSettingsWireBody(request),
      signal,
    );
    return decodeConsoleRuntimeSettingsResponse(raw);
  }

export async function getTurnLimits(ctx: GatewayClientContext, signal?: AbortSignal): Promise<TurnLimitsResponse> {
    const raw = await ctx.requestJson('GET', '/diagnostics/console/turn-limits', undefined, signal);
    return decodeTurnLimitsResponse(raw);
  }

export async function updateTurnLimits(ctx: GatewayClientContext, verdictTurnMinutes: number, signal?: AbortSignal): Promise<TurnLimitsResponse> {
    const raw = await ctx.requestJson('PUT', '/diagnostics/console/turn-limits', { verdictTurnMinutes }, signal);
    return decodeTurnLimitsResponse(raw);
  }

export function getSystemHealth(ctx: GatewayClientContext, projectId?: string | null, signal?: AbortSignal): Promise<ConsoleSystemHealthResponse> {
    return fetchConsoleSystemHealth(ctx.requestJson, projectId, signal);
  }

export function runDoctorPlaybook(ctx: GatewayClientContext, request: ConsoleDoctorActionRequest, signal?: AbortSignal): Promise<ConsoleDoctorReceiptResponse> {
    return postConsoleDoctorRun(ctx.requestJson, request, signal);
  }

export function evaluateAutopilotPreflightCoverage(ctx: GatewayClientContext, request: AutopilotPreflightCoverageRequest, signal?: AbortSignal): Promise<AutopilotPreflightCoverageResponse> {
    return postAutopilotPreflightCoverage(ctx.requestJson, request, signal);
  }

export function listPendingMemoryAdmissions(ctx: GatewayClientContext, signal?: AbortSignal): Promise<PendingMemoryAdmissionsResponse> {
    return fetchPendingMemoryAdmissions(ctx.requestJson, signal);
  }

export function decideMemoryAdmission(ctx: GatewayClientContext, decisionId: string, request: DecideDeferredMemoryRequest, signal?: AbortSignal): Promise<DagMemoryAdmissionReceipt> {
    return postDecideMemoryAdmission(ctx.requestJson, decisionId, request, signal);
  }

export function listMcpRegistry(ctx: GatewayClientContext, optionsOrSignal?: ListMcpRegistryOptions | AbortSignal): Promise<ConsoleMcpRegistryResponse> {
    return fetchMcpRegistry(ctx.requestJson, optionsOrSignal);
  }

export function probeMcpRegistryServer(ctx: GatewayClientContext, serverId: string, workspaceId?: string | null, signal?: AbortSignal): Promise<ConsoleMcpRegistryProbeResponse> {
    return probeMcpRegistryServerWire(ctx.requestJson, serverId, workspaceId, signal);
  }

export function syncMcpRegistryServerPins(ctx: GatewayClientContext, serverId: string, signal?: AbortSignal): Promise<ConsoleMcpRegistryResponse> {
    return syncMcpRegistryServerPinsWire(ctx.requestJson, serverId, signal);
  }

export function discoverMcpCandidates(ctx: GatewayClientContext, workspaceId?: string | null, signal?: AbortSignal): Promise<DiscoveredMcpCandidatesResponse> {
    return fetchDiscoveredMcpCandidates(ctx.requestJson, workspaceId, signal);
  }

export function upsertMcpRegistryServer(ctx: GatewayClientContext, request: UpsertMcpRegistryServerRequest, signal?: AbortSignal): Promise<ConsoleMcpRegistryResponse> {
    return putMcpRegistryServer(ctx.requestJson, request, signal);
  }

export function deleteMcpRegistryServer(ctx: GatewayClientContext, serverId: string, signal?: AbortSignal): Promise<ConsoleMcpRegistryResponse> {
    return deleteMcpRegistryServerWire(ctx.requestJson, serverId, signal);
  }

export function resolveMcpRoleMount(ctx: GatewayClientContext, request: ResolveMcpRoleMountRequest, signal?: AbortSignal): Promise<ResolveMcpRoleMountResponse> {
    return postResolveMcpRoleMount(ctx.requestJson, request, signal);
  }

export function fetchMcpCliSyncStatus(ctx: GatewayClientContext, workspaceId?: string | null, signal?: AbortSignal): Promise<McpCliSyncOverviewResponse> {
    return fetchMcpCliSyncStatusWire(ctx.requestJson, workspaceId, signal);
  }

export function syncMcpServerCliTargets(ctx: GatewayClientContext, serverId: string, request: SyncMcpServerCliTargetsRequest, signal?: AbortSignal): Promise<McpCliSyncOverviewResponse> {
    return syncMcpServerCliTargetsWire(ctx.requestJson, serverId, request, signal);
  }

export function preflightMcpRegistry(ctx: GatewayClientContext, request?: PreflightMcpRegistryRequest, signal?: AbortSignal): Promise<McpRegistryPreflightResponse> {
    return preflightMcpRegistryWire(ctx.requestJson, request, signal);
  }
