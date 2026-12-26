import type { Dispatch, SetStateAction } from 'react';
import type {
  ConsoleMcpRegistryResponse,
  ConsoleMcpServerItem,
  DiscoveredMcpCandidateItem,
  McpAccessClass,
  McpCliEngineTarget,
  UpsertMcpRegistryServerRequest,
} from '../../api/types';
import {
  buildCandidateImportRequest,
  buildProjectImportWorkspaceIds,
  serverMatchesWorkspace,
  type McpCatalogClient,
  type McpCatalogScopeMode,
} from './mcpCatalogDataOps';
import type { ParsedQuickMcpDraft } from './mcpQuickPasteParser';

export function buildQuickDraftUpsertRequest(
  draft: ParsedQuickMcpDraft,
  accessClass: McpAccessClass,
  scopeMode: McpCatalogScopeMode,
  activeWorkspaceId: string | null | undefined,
): UpsertMcpRegistryServerRequest {
  const trimmedWs = activeWorkspaceId?.trim() ?? '';
  const isWorkspace = scopeMode === 'project' && trimmedWs.length > 0;
  return {
    serverId: draft.serverId,
    displayName: draft.displayName,
    transport: draft.transport,
    command: draft.transport === 'stdio' ? draft.command : null,
    args: draft.transport === 'stdio' ? [...draft.args] : [],
    url: draft.transport === 'streamable_http' ? draft.url : null,
    envKeys: [...draft.envKeys],
    accessClass,
    scope: isWorkspace ? 'workspace' : 'global',
    workspaceIds: isWorkspace ? [trimmedWs] : [],
    enabled: true,
    description: draft.description,
  };
}

export function isCandidateUnregisteredForScope(
  candidate: DiscoveredMcpCandidateItem,
  registered: ConsoleMcpServerItem | undefined,
  scopeMode: McpCatalogScopeMode,
  activeWorkspaceId: string | null | undefined,
): boolean {
  if (!candidate.importable) return false;
  if (scopeMode === 'global') return registered === undefined;
  const trimmedWs = activeWorkspaceId?.trim() ?? '';
  if (trimmedWs.length === 0) return false;
  if (registered?.scope === 'global') return false;
  return registered === undefined || !serverMatchesWorkspace(registered, trimmedWs);
}

export async function executeQuickConnectDrafts(params: {
  readonly client: McpCatalogClient;
  readonly drafts: readonly ParsedQuickMcpDraft[];
  readonly accessClass: McpAccessClass;
  readonly targetClis: readonly McpCliEngineTarget[];
  readonly scopeMode: McpCatalogScopeMode;
  readonly activeWorkspaceId: string | null | undefined;
  readonly setRegistry: Dispatch<SetStateAction<ConsoleMcpRegistryResponse | null>>;
  readonly connectClisForServer?:
    | ((serverId: string, clis: readonly McpCliEngineTarget[]) => Promise<void>)
    | undefined;
  readonly syncDiscoveryAfterMutation: () => Promise<void>;
}): Promise<void> {
  const upsert = params.client.upsertMcpRegistryServer;
  if (upsert === undefined) return;
  for (const draft of params.drafts) {
    const req = buildQuickDraftUpsertRequest(
      draft,
      params.accessClass,
      params.scopeMode,
      params.activeWorkspaceId,
    );
    const updated = await upsert.call(params.client, req);
    params.setRegistry(updated);
    if (params.targetClis.length > 0 && params.connectClisForServer !== undefined) {
      await params.connectClisForServer(req.serverId, params.targetClis);
    }
  }
  await params.syncDiscoveryAfterMutation();
}

export async function executeBulkImportCandidates(params: {
  readonly client: McpCatalogClient;
  readonly candidates: readonly DiscoveredMcpCandidateItem[];
  readonly registeredServers: readonly ConsoleMcpServerItem[];
  readonly accessByKey: Readonly<Record<string, McpAccessClass>>;
  readonly targetClis: readonly McpCliEngineTarget[];
  readonly scopeMode: McpCatalogScopeMode;
  readonly activeWorkspaceId: string | null | undefined;
  readonly setRegistry: Dispatch<SetStateAction<ConsoleMcpRegistryResponse | null>>;
  readonly connectClisForServer?:
    | ((serverId: string, clis: readonly McpCliEngineTarget[]) => Promise<void>)
    | undefined;
  readonly syncDiscoveryAfterMutation: () => Promise<void>;
}): Promise<void> {
  const upsert = params.client.upsertMcpRegistryServer;
  if (upsert === undefined) return;
  const registeredById = new Map(params.registeredServers.map((s) => [s.serverId, s]));
  const trimmedWs = params.activeWorkspaceId?.trim() ?? '';

  for (const candidate of params.candidates) {
    const existing = registeredById.get(candidate.serverId);
    if (!isCandidateUnregisteredForScope(candidate, existing, params.scopeMode, trimmedWs)) {
      continue;
    }
    const key = `${candidate.source}:${candidate.serverId}`;
    const access = params.accessByKey[key] ?? candidate.suggestedAccessClass;
    const req =
      params.scopeMode === 'project'
        ? buildCandidateImportRequest(
            candidate,
            access,
            'workspace',
            buildProjectImportWorkspaceIds(existing, trimmedWs),
          )
        : buildCandidateImportRequest(candidate, access, 'global', []);
    const updated = await upsert.call(params.client, req);
    params.setRegistry(updated);
    if (params.targetClis.length > 0 && params.connectClisForServer !== undefined) {
      await params.connectClisForServer(req.serverId, params.targetClis);
    }
  }
  await params.syncDiscoveryAfterMutation();
}
