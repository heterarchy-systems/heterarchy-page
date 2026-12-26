import type {
  ConsoleMcpRegistryResponse,
  ConsoleMcpServerItem,
  ConsoleProjectItem,
  DiscoveredMcpCandidateItem,
  McpAccessClass,
  McpScope,
  UpsertMcpRegistryServerRequest,
} from '../../api/types';
import type { GatewayClient } from '../../api/gatewayClient';

export type McpCatalogClient = Partial<
  Pick<
    GatewayClient,
    | 'listMcpRegistry'
    | 'probeMcpRegistryServer'
    | 'syncMcpRegistryServerPins'
    | 'discoverMcpCandidates'
    | 'upsertMcpRegistryServer'
    | 'deleteMcpRegistryServer'
    | 'resolveMcpRoleMount'
    | 'fetchMcpCliSyncStatus'
    | 'syncMcpServerCliTargets'
    | 'preflightMcpRegistry'
  >
>;

export type McpCatalogScopeMode = 'global' | 'project';

export function mergeUniqueWorkspaceIds(
  existing: readonly string[],
  addition: string | null | undefined,
): readonly string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [
    ...existing,
    ...(addition !== null && addition !== undefined ? [addition] : []),
  ]) {
    const trimmed = raw.trim();
    const key = trimmed.toLowerCase();
    if (trimmed.length > 0 && !seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out;
}

export function serverMatchesWorkspace(
  server: ConsoleMcpServerItem,
  workspaceId: string | null | undefined,
): boolean {
  const key = workspaceId?.trim().toLowerCase() ?? '';
  if (server.scope !== 'workspace' || key.length === 0) return false;
  return server.workspaceIds.some((id) => id.toLowerCase() === key);
}

export function buildCandidateImportRequest(
  candidate: DiscoveredMcpCandidateItem,
  accessClass: McpAccessClass,
  scope: McpScope,
  workspaceIds: readonly string[],
): UpsertMcpRegistryServerRequest {
  return {
    serverId: candidate.serverId,
    displayName: candidate.displayName,
    transport: candidate.transport,
    command: candidate.transport === 'stdio' ? candidate.command : null,
    args: candidate.transport === 'stdio' ? [...candidate.args] : [],
    url: candidate.transport === 'streamable_http' ? candidate.url : null,
    envKeys: [...candidate.envKeys],
    accessClass,
    scope,
    workspaceIds: scope === 'workspace' ? [...workspaceIds] : [],
    enabled: true,
    description: candidate.description,
  };
}

export function buildProjectImportWorkspaceIds(
  registered: ConsoleMcpServerItem | undefined,
  activeWorkspaceId: string,
): readonly string[] {
  const base = registered?.scope === 'workspace' ? registered.workspaceIds : [];
  return mergeUniqueWorkspaceIds(base, activeWorkspaceId);
}

export function buildProjectUnbindRequest(
  server: ConsoleMcpServerItem,
  activeWorkspaceId: string,
): UpsertMcpRegistryServerRequest | null {
  const targetKey = activeWorkspaceId.trim().toLowerCase();
  if (server.scope !== 'workspace' || targetKey.length === 0) return null;
  const remaining = server.workspaceIds.filter((id) => id.toLowerCase() !== targetKey);
  if (remaining.length === 0) return null;
  return {
    serverId: server.serverId,
    displayName: server.displayName,
    transport: server.transport,
    command: server.command,
    args: server.args,
    url: server.url,
    envKeys: server.envKeys,
    accessClass: server.accessClass,
    scope: 'workspace',
    workspaceIds: remaining,
    enabled: server.enabled,
    description: server.description,
  };
}

export function buildToggleEnabledRequest(
  server: ConsoleMcpServerItem,
): UpsertMcpRegistryServerRequest {
  return {
    serverId: server.serverId,
    displayName: server.displayName,
    transport: server.transport,
    command: server.command,
    args: server.args,
    url: server.url,
    envKeys: server.envKeys,
    accessClass: server.accessClass,
    scope: server.scope,
    workspaceIds: server.workspaceIds,
    enabled: !server.enabled,
    description: server.description,
  };
}

export function changesMcpPinnedToolTarget(
  server: ConsoleMcpServerItem,
  request: UpsertMcpRegistryServerRequest,
): boolean {
  const scope = request.scope;
  const currentWorkspaceIds = server.scope === 'workspace'
    ? server.workspaceIds.map((id) => id.trim().toLowerCase()).sort()
    : [];
  const nextWorkspaceIds = scope === 'workspace'
    ? (request.workspaceIds ?? []).map((id) => id.trim().toLowerCase()).sort()
    : [];
  const currentArgs = server.transport === 'stdio' ? server.args : [];
  const nextArgs = request.transport === 'stdio' ? (request.args ?? []) : [];
  return server.transport !== request.transport ||
    server.command !== (request.transport === 'stdio' ? (request.command ?? null) : null) ||
    currentArgs.length !== nextArgs.length ||
    currentArgs.some((arg, index) => arg !== nextArgs[index]) ||
    server.url !== (request.transport === 'streamable_http' ? (request.url ?? null) : null) ||
    server.accessClass !== request.accessClass ||
    server.scope !== scope ||
    currentWorkspaceIds.length !== nextWorkspaceIds.length ||
    currentWorkspaceIds.some((id, index) => id !== nextWorkspaceIds[index]);
}

export function isCandidateRecommendedForWorkspace(
  candidate: DiscoveredMcpCandidateItem,
  activeWorkspaceId: string | null | undefined,
): boolean {
  const activeKey = activeWorkspaceId?.trim().toLowerCase() ?? '';
  if (activeKey.length === 0) return false;
  if (candidate.source === 'workspace_config') return true;
  return candidate.suggestedWorkspaceIds.some((id) => id.toLowerCase() === activeKey);
}

export function sortCandidatesForMode(
  candidates: readonly DiscoveredMcpCandidateItem[],
  scopeMode: McpCatalogScopeMode,
  activeWorkspaceId: string | null | undefined,
): readonly DiscoveredMcpCandidateItem[] {
  if (scopeMode !== 'project') return candidates;
  const recommended: DiscoveredMcpCandidateItem[] = [];
  const rest: DiscoveredMcpCandidateItem[] = [];
  for (const candidate of candidates) {
    if (isCandidateRecommendedForWorkspace(candidate, activeWorkspaceId)) {
      recommended.push(candidate);
    } else {
      rest.push(candidate);
    }
  }
  return [...recommended, ...rest];
}

export function resolveWorkspaceNames(
  workspaceIds: readonly string[],
  projects: readonly ConsoleProjectItem[],
  activeWorkspaceId?: string | null,
  activeProjectName?: string | null,
): string {
  const byId = new Map<string, string>();
  for (const project of projects) {
    byId.set(project.workspaceId.toLowerCase(), project.displayName);
  }
  const activeTrimmed = activeWorkspaceId?.trim();
  if (activeTrimmed !== undefined && activeTrimmed.length > 0 && activeProjectName) {
    const key = activeTrimmed.toLowerCase();
    if (!byId.has(key)) byId.set(key, activeProjectName);
  }
  return workspaceIds.map((id) => byId.get(id.toLowerCase()) ?? id.slice(0, 8)).join(', ');
}

export function resolveActiveScopeLabel(
  projects: readonly ConsoleProjectItem[],
  activeWorkspaceId: string | null | undefined,
  activeProjectName: string | null | undefined,
  fallbackLabel: string,
): string {
  const trimmedName = activeProjectName?.trim();
  if (trimmedName !== undefined && trimmedName.length > 0) return trimmedName;
  const trimmedId = activeWorkspaceId?.trim();
  if (trimmedId !== undefined && trimmedId.length > 0) {
    const matched = projects.find((p) => p.workspaceId.toLowerCase() === trimmedId.toLowerCase());
    return matched?.displayName ?? trimmedId.slice(0, 8);
  }
  return fallbackLabel;
}

export interface McpCatalogLoadBundle {
  readonly registry: ConsoleMcpRegistryResponse | null;
  readonly registryError: string | null;
  readonly candidates: readonly DiscoveredMcpCandidateItem[] | null;
  readonly discoveryError: string | null;
}

function formatCatalogLoadError(reason: unknown, fallbackMessage: string): string {
  return reason instanceof Error ? reason.message : fallbackMessage;
}

export async function fetchMcpCatalogBundle(params: {
  readonly client: McpCatalogClient | undefined;
  readonly discoverWorkspaceId: string | null | undefined;
  readonly fallbackError: string;
  readonly signal?: AbortSignal | undefined;
}): Promise<McpCatalogLoadBundle> {
  const fetchList = params.client?.listMcpRegistry;
  const fetchDiscover = params.client?.discoverMcpCandidates;
  const listPromise = fetchList !== undefined ? fetchList.call(params.client, params.signal) : null;
  const discoverPromise =
    fetchDiscover !== undefined
      ? fetchDiscover.call(params.client, params.discoverWorkspaceId, params.signal)
      : null;
  const [listOutcome, discoverOutcome] = await Promise.allSettled([listPromise, discoverPromise]);

  const registry = listOutcome.status === 'fulfilled' ? listOutcome.value : null;
  const registryError =
    listOutcome.status === 'rejected'
      ? formatCatalogLoadError(listOutcome.reason, params.fallbackError)
      : null;

  let candidates: readonly DiscoveredMcpCandidateItem[] | null = null;
  let discoveryError: string | null = null;
  if (discoverPromise !== null) {
    if (discoverOutcome.status === 'fulfilled' && discoverOutcome.value !== null) {
      candidates = discoverOutcome.value.candidates;
    } else if (discoverOutcome.status === 'rejected') {
      discoveryError = formatCatalogLoadError(discoverOutcome.reason, params.fallbackError);
    }
  } else if (registry?.discoveredCandidates !== undefined) {
    candidates = registry.discoveredCandidates;
  }

  return { registry, registryError, candidates, discoveryError };
}

export async function fetchDiscoveryCandidatesSafely(
  client: McpCatalogClient | undefined,
  discoverWorkspaceId: string | null | undefined,
): Promise<readonly DiscoveredMcpCandidateItem[] | null> {
  const fetchDiscover = client?.discoverMcpCandidates;
  if (fetchDiscover === undefined) return null;
  try {
    return (await fetchDiscover.call(client, discoverWorkspaceId)).candidates;
  } catch {
    return null;
  }
}
