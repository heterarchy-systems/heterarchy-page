import { WireDecodeError } from '../../shared/decode';
import {
  decodeMcpCliSyncOverviewResponse,
  decodeMcpRegistryPreflightResponse,
} from './decoders/mcpCliSyncDecoders';
import {
  decodeAutopilotPreflightCoverageResponse,
  decodeConsoleDoctorReceiptResponse,
  decodeConsoleMcpRegistryProbeResponse,
decodeConsoleMcpRegistryResponse,
  decodeConsoleSystemHealthResponse,
  decodeDagMemoryAdmissionReceipt,
  decodePendingMemoryAdmissionsResponse,
  decodeResolveMcpRoleMountResponse,
} from './wave2ConsoleDecoders';
import type {
  McpCliSyncOverviewResponse,
  McpRegistryPreflightResponse,
  PreflightMcpRegistryRequest,
  SyncMcpServerCliTargetsRequest,
} from './types/mcpCliSync';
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
import { type GatewayRequestJsonFn } from './clients/clientContext';

export async function fetchConsoleSystemHealth(
  requestJson: GatewayRequestJsonFn,
  projectId?: string | null,
  signal?: AbortSignal,
): Promise<ConsoleSystemHealthResponse> {
  const qs =
    projectId !== undefined && projectId !== null && projectId.trim().length > 0
      ? `?projectId=${encodeURIComponent(projectId.trim())}`
      : '';
  const raw = await requestJson(
    'GET',
    `/diagnostics/console/system-health${qs}`,
    undefined,
    signal,
  );
  return decodeConsoleSystemHealthResponse(raw);
}

export async function postConsoleDoctorRun(
  requestJson: GatewayRequestJsonFn,
  request: ConsoleDoctorActionRequest,
  signal?: AbortSignal,
): Promise<ConsoleDoctorReceiptResponse> {
  const wireBody = {
    action: request.action,
    projectId: request.projectId ?? null,
    requestId: null,
  };
  const raw = await requestJson(
    'POST',
    '/diagnostics/console/doctor/run',
    wireBody,
    signal,
  );
  return decodeConsoleDoctorReceiptResponse(raw);
}

export async function postAutopilotPreflightCoverage(
  requestJson: GatewayRequestJsonFn,
  request: AutopilotPreflightCoverageRequest,
  signal?: AbortSignal,
): Promise<AutopilotPreflightCoverageResponse> {
  const wireBody = {
    goalPrompt: request.goalPrompt,
    explicitAcceptanceCriteria: request.explicitAcceptanceCriteria ?? [],
    interviewAnswers: request.interviewAnswers ?? [],
    skipInterview: request.skipInterview ?? false,
    taskLane: null,
  };
  const raw = await requestJson(
    'POST',
    '/diagnostics/console/autopilot/preflight-coverage',
    wireBody,
    signal,
  );
  return decodeAutopilotPreflightCoverageResponse(raw);
}

export async function fetchPendingMemoryAdmissions(
  requestJson: GatewayRequestJsonFn,
  signal?: AbortSignal,
): Promise<PendingMemoryAdmissionsResponse> {
  const raw = await requestJson(
    'GET',
    '/diagnostics/console/memory-admissions/pending',
    undefined,
    signal,
  );
  return decodePendingMemoryAdmissionsResponse(raw);
}

export async function postDecideMemoryAdmission(
  requestJson: GatewayRequestJsonFn,
  decisionId: string,
  request: DecideDeferredMemoryRequest,
  signal?: AbortSignal,
): Promise<DagMemoryAdmissionReceipt> {
  const wireBody = {
    action: request.action,
    title: request.title ?? null,
    targetPath: request.targetPath ?? null,
    tags: request.tags ?? null,
    markdownBody: request.markdownBody ?? null,
  };
  const raw = await requestJson(
    'POST',
    `/diagnostics/console/memory-admissions/${encodeURIComponent(decisionId)}/decide`,
    wireBody,
    signal,
  );
  return decodeDagMemoryAdmissionReceipt(raw);
}

export interface ListMcpRegistryOptions {
  readonly workspaceId?: string | null | undefined;
  readonly includeDiscovered?: boolean | undefined;
  readonly signal?: AbortSignal | undefined;
}

function buildMcpRegistryQuery(
  workspaceId: string | null | undefined,
  includeDiscovered: boolean,
): string {
  const search = new URLSearchParams();
  if (includeDiscovered) {
    search.set('includeDiscovered', 'true');
  }
  const trimmed = workspaceId?.trim();
  if (trimmed !== undefined && trimmed.length > 0) {
    search.set('workspaceId', trimmed);
  }
  const qs = search.toString();
  return qs.length > 0 ? `?${qs}` : '';
}

function resolveListMcpOptions(
  optionsOrSignal?: ListMcpRegistryOptions | AbortSignal,
): {
  readonly workspaceId: string | null;
  readonly includeDiscovered: boolean;
  readonly signal: AbortSignal | undefined;
} {
  if (optionsOrSignal === undefined) {
    return { workspaceId: null, includeDiscovered: false, signal: undefined };
  }
  if (
    (typeof AbortSignal !== 'undefined' && optionsOrSignal instanceof AbortSignal) ||
    'aborted' in optionsOrSignal
  ) {
    return { workspaceId: null, includeDiscovered: false, signal: optionsOrSignal };
  }
  const trimmed = optionsOrSignal.workspaceId?.trim();
  return {
    workspaceId: trimmed !== undefined && trimmed.length > 0 ? trimmed : null,
    includeDiscovered: optionsOrSignal.includeDiscovered === true,
    signal: optionsOrSignal.signal,
  };
}

export async function fetchMcpRegistry(
  requestJson: GatewayRequestJsonFn,
  optionsOrSignal?: ListMcpRegistryOptions | AbortSignal,
): Promise<ConsoleMcpRegistryResponse> {
  const { workspaceId, includeDiscovered, signal } = resolveListMcpOptions(optionsOrSignal);
  const raw = await requestJson(
    'GET',
    `/diagnostics/console/mcp-registry${buildMcpRegistryQuery(workspaceId, includeDiscovered)}`,
    undefined,
    signal,
  );
  return decodeConsoleMcpRegistryResponse(raw);
}

export async function probeMcpRegistryServer(
  requestJson: GatewayRequestJsonFn,
  serverId: string,
  workspaceId?: string | null,
  signal?: AbortSignal,
): Promise<ConsoleMcpRegistryProbeResponse> {
  const trimmedWorkspaceId = workspaceId?.trim();
  const raw = await requestJson(
    'POST',
    `/diagnostics/console/mcp-registry/${encodeURIComponent(serverId)}/probe`,
    trimmedWorkspaceId === undefined || trimmedWorkspaceId.length === 0
      ? {}
      : { workspaceId: trimmedWorkspaceId },
    signal,
  );
  const response = decodeConsoleMcpRegistryProbeResponse(raw);
  if (response.serverId !== serverId) {
    throw new WireDecodeError('diagnostics.mcpRegistryProbe.serverId', 'does not match requested server');
  }
  return response;
}

export async function syncMcpRegistryServerPins(
  requestJson: GatewayRequestJsonFn,
  serverId: string,
  signal?: AbortSignal,
): Promise<ConsoleMcpRegistryResponse> {
  const raw = await requestJson(
    'POST',
    `/diagnostics/console/mcp-registry/${encodeURIComponent(serverId)}/sync-pins`,
    {},
    signal,
  );
  return decodeConsoleMcpRegistryResponse(raw);
}

export async function fetchDiscoveredMcpCandidates(
  requestJson: GatewayRequestJsonFn,
  workspaceId?: string | null,
  signal?: AbortSignal,
): Promise<DiscoveredMcpCandidatesResponse> {
  const decoded = await fetchMcpRegistry(requestJson, {
    workspaceId: workspaceId ?? null,
    includeDiscovered: true,
    signal,
  });
  return { candidates: decoded.discoveredCandidates ?? [] };
}

export async function putMcpRegistryServer(
  requestJson: GatewayRequestJsonFn,
  request: UpsertMcpRegistryServerRequest,
  signal?: AbortSignal,
): Promise<ConsoleMcpRegistryResponse> {
  const scope = request.scope;
  const wireBody = {
    serverId: request.serverId,
    displayName: request.displayName ?? null,
    transport: request.transport,
    command: request.transport === 'stdio' ? (request.command ?? null) : null,
    args: request.transport === 'stdio' ? (request.args ?? []) : [],
    url: request.transport === 'streamable_http' ? (request.url ?? null) : null,
    envKeys: request.envKeys ?? [],
    accessClass: request.accessClass,
    scope,
    workspaceIds: scope === 'workspace' ? [...(request.workspaceIds ?? [])] : [],
    enabled: request.enabled,
    description: request.description ?? '',
    ...(request.pinnedTools === undefined || request.pinnedTools === null
      ? {}
      : { pinnedTools: request.pinnedTools.map((pin) => ({ ...pin })) }),
  };
  const raw = await requestJson(
    'PUT',
    `/diagnostics/console/mcp-registry/${encodeURIComponent(request.serverId)}`,
    wireBody,
    signal,
  );
  return decodeConsoleMcpRegistryResponse(raw);
}

export async function deleteMcpRegistryServer(
  requestJson: GatewayRequestJsonFn,
  serverId: string,
  signal?: AbortSignal,
): Promise<ConsoleMcpRegistryResponse> {
  const raw = await requestJson(
    'DELETE',
    `/diagnostics/console/mcp-registry/${encodeURIComponent(serverId)}`,
    undefined,
    signal,
  );
  return decodeConsoleMcpRegistryResponse(raw);
}

export async function postResolveMcpRoleMount(
  requestJson: GatewayRequestJsonFn,
  request: ResolveMcpRoleMountRequest,
  signal?: AbortSignal,
): Promise<ResolveMcpRoleMountResponse> {
  const wireBody = {
    role: request.role,
    requestedServerIds: null,
    workspaceId: request.workspaceId ?? null,
  };
  const raw = await requestJson(
    'POST',
    '/diagnostics/console/mcp-registry/resolve-role-mount',
    wireBody,
    signal,
  );
  return decodeResolveMcpRoleMountResponse(raw);
}

function buildOptionalWorkspaceQuery(workspaceId: string | null | undefined): string {
  const trimmed = workspaceId?.trim();
  return trimmed !== undefined && trimmed.length > 0
    ? `?workspaceId=${encodeURIComponent(trimmed)}`
    : '';
}

export async function fetchMcpCliSyncStatus(
  requestJson: GatewayRequestJsonFn,
  workspaceId?: string | null,
  signal?: AbortSignal,
): Promise<McpCliSyncOverviewResponse> {
  const qs = buildOptionalWorkspaceQuery(workspaceId);
  const raw = await requestJson(
    'GET',
    `/diagnostics/console/mcp-registry/cli-status${qs}`,
    undefined,
    signal,
  );
  return decodeMcpCliSyncOverviewResponse(raw);
}

export async function syncMcpServerCliTargets(
  requestJson: GatewayRequestJsonFn,
  serverId: string,
  request: SyncMcpServerCliTargetsRequest,
  signal?: AbortSignal,
): Promise<McpCliSyncOverviewResponse> {
  const trimmedWorkspaceId = request.workspaceId?.trim();
  const wireBody = {
    connectClis: [...request.connectClis],
    disconnectClis: [...(request.disconnectClis ?? [])],
    workspaceId:
      trimmedWorkspaceId !== undefined && trimmedWorkspaceId.length > 0
        ? trimmedWorkspaceId
        : null,
  };
  const raw = await requestJson(
    'POST',
    `/diagnostics/console/mcp-registry/${encodeURIComponent(serverId)}/cli-sync`,
    wireBody,
    signal,
  );
  return decodeMcpCliSyncOverviewResponse(raw);
}

export async function preflightMcpRegistry(
  requestJson: GatewayRequestJsonFn,
  request?: PreflightMcpRegistryRequest,
  signal?: AbortSignal,
): Promise<McpRegistryPreflightResponse> {
  const trimmedWorkspaceId = request?.workspaceId?.trim();
  const wireBody = {
    workspaceId:
      trimmedWorkspaceId !== undefined && trimmedWorkspaceId.length > 0
        ? trimmedWorkspaceId
        : null,
    serverIds: null,
  };
  const raw = await requestJson(
    'POST',
    '/diagnostics/console/mcp-registry/preflight',
    wireBody,
    signal,
  );
  return decodeMcpRegistryPreflightResponse(raw);
}
