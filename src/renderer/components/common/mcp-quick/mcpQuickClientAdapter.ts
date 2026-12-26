import { DEFAULT_GATEWAY_URL } from '../../../../shared/ipc';
import { requestConsoleJson } from '../../../api/consoleJsonRequest';
import type {
  ConsoleMcpRegistryResponse,
  McpCliEngineTarget,
  McpCliSyncOverviewResponse,
  McpRegistryPreflightResponse,
  SyncMcpServerCliTargetsRequest,
  UpsertMcpRegistryServerRequest,
} from '../../../api/types';
import {
  fetchMcpCliSyncStatus,
  fetchMcpRegistry,
  preflightMcpRegistry,
  putMcpRegistryServer,
  syncMcpServerCliTargets,
} from '../../../api/wave2ConsoleClient';
import type { McpCatalogClient } from '../../settings/mcpCatalogDataOps';
import { type GatewayRequestJsonFn } from '../../../api/clients/clientContext';

export interface ResolvedMcpQuickApi {
  readonly listRegistry: (
    workspaceId: string | null,
    signal?: AbortSignal,
  ) => Promise<ConsoleMcpRegistryResponse>;
  readonly upsertServer: (
    request: UpsertMcpRegistryServerRequest,
    signal?: AbortSignal,
  ) => Promise<ConsoleMcpRegistryResponse>;
  readonly fetchCliStatus: (
    workspaceId: string | null,
    signal?: AbortSignal,
  ) => Promise<McpCliSyncOverviewResponse>;
  readonly syncCliTargets: (
    serverId: string,
    request: SyncMcpServerCliTargetsRequest,
    signal?: AbortSignal,
  ) => Promise<McpCliSyncOverviewResponse>;
  readonly preflight: (
    workspaceId: string | null,
    signal?: AbortSignal,
  ) => Promise<McpRegistryPreflightResponse>;
}

export function mapEngineToMcpCliTarget(
  raw: string | null | undefined,
): McpCliEngineTarget | null {
  if (raw === null || raw === undefined) return null;
  const lower = raw.trim().toLowerCase();
  if (lower === 'agy' || lower.includes('gemini') || lower.includes('antigravity')) {
    return 'gemini';
  }
  if (lower === 'claude' || lower.includes('anthropic')) {
    return 'claude';
  }
  if (lower === 'codex' || lower.includes('openai')) {
    return 'codex';
  }
  return null;
}

function createDirectRequestJson(gatewayUrl: string | undefined): GatewayRequestJsonFn {
  const targetUrl = gatewayUrl ?? DEFAULT_GATEWAY_URL;
  return (method, path, body, signal) =>
    requestConsoleJson(method, path, body, { gatewayUrl: targetUrl, signal });
}

export function resolveMcpQuickApi(
  client: McpCatalogClient | undefined,
  gatewayUrl: string | undefined,
): ResolvedMcpQuickApi {
  const directReq = createDirectRequestJson(gatewayUrl);
  return {
    listRegistry: (workspaceId, signal) =>
      client?.listMcpRegistry !== undefined
        ? client.listMcpRegistry({ workspaceId, includeDiscovered: true, signal })
        : fetchMcpRegistry(directReq, { workspaceId, includeDiscovered: true, signal }),
    upsertServer: (request, signal) =>
      client?.upsertMcpRegistryServer !== undefined
        ? signal !== undefined
          ? client.upsertMcpRegistryServer(request, signal)
          : client.upsertMcpRegistryServer(request)
        : putMcpRegistryServer(directReq, request, signal),
    fetchCliStatus: (workspaceId, signal) =>
      client?.fetchMcpCliSyncStatus !== undefined
        ? signal !== undefined
          ? client.fetchMcpCliSyncStatus(workspaceId, signal)
          : client.fetchMcpCliSyncStatus(workspaceId)
        : fetchMcpCliSyncStatus(directReq, workspaceId, signal),
    syncCliTargets: (serverId, request, signal) =>
      client?.syncMcpServerCliTargets !== undefined
        ? signal !== undefined
          ? client.syncMcpServerCliTargets(serverId, request, signal)
          : client.syncMcpServerCliTargets(serverId, request)
        : syncMcpServerCliTargets(directReq, serverId, request, signal),
    preflight: (workspaceId, signal) =>
      client?.preflightMcpRegistry !== undefined
        ? signal !== undefined
          ? client.preflightMcpRegistry({ workspaceId }, signal)
          : client.preflightMcpRegistry({ workspaceId })
        : preflightMcpRegistry(directReq, { workspaceId }, signal),
  };
}
