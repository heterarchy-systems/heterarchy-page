import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import {
  ALL_MCP_CLI_TARGETS,
  type ConsoleMcpRegistryResponse,
  type ConsoleMcpServerItem,
  type DiscoveredMcpCandidateItem,
  type McpAccessClass,
  type McpCliEngineTarget,
  type McpServerCliSyncStatusItem,
  type McpServerPreflightItem,
} from '../../../api/types';
import {
  buildCandidateImportRequest,
  buildToggleEnabledRequest,
  serverMatchesWorkspace,
  type McpCatalogClient,
} from '../../settings/mcpCatalogDataOps';
import { buildQuickDraftUpsertRequest } from '../../settings/mcpCatalogBatchActions';
import type { ParsedQuickMcpDraft } from '../../settings/mcpQuickPasteParser';
import { resolveMcpQuickApi, type ResolvedMcpQuickApi } from './mcpQuickClientAdapter';

export interface UseMcpQuickConnectParams {
  readonly open: boolean;
  readonly workspaceId?: string | null | undefined;
  readonly client?: McpCatalogClient | undefined;
  readonly gatewayUrl?: string | undefined;
  readonly online?: boolean | undefined;
}

function useMcpQuickLoader(params: {
  readonly api: ResolvedMcpQuickApi;
  readonly loadKey: string | null;
  readonly normalizedWs: string | null;
  readonly setRegistry: Dispatch<SetStateAction<ConsoleMcpRegistryResponse | null>>;
  readonly setCliSyncById: Dispatch<SetStateAction<ReadonlyMap<string, McpServerCliSyncStatusItem>>>;
  readonly setPreflightById: Dispatch<SetStateAction<ReadonlyMap<string, McpServerPreflightItem>>>;
  readonly setErrorText: Dispatch<SetStateAction<string | null>>;
  readonly setSettledKey: Dispatch<SetStateAction<string | null>>;
}): void {
  const {
    api,
    loadKey,
    normalizedWs,
    setRegistry,
    setCliSyncById,
    setPreflightById,
    setErrorText,
    setSettledKey,
  } = params;

  useEffect(() => {
    if (loadKey === null) return undefined;
    const controller = new AbortController();
    void Promise.allSettled([
      api.listRegistry(normalizedWs, controller.signal),
      api.fetchCliStatus(normalizedWs, controller.signal),
      api.preflight(normalizedWs, controller.signal),
    ]).then(([regOut, cliOut, pfOut]) => {
      if (controller.signal.aborted) return;
      if (regOut.status === 'fulfilled') {
        setRegistry(regOut.value);
        setErrorText(null);
      } else {
        setErrorText(regOut.reason instanceof Error ? regOut.reason.message : String(regOut.reason));
      }
      if (cliOut.status === 'fulfilled') {
        setCliSyncById(new Map(cliOut.value.servers.map((item) => [item.serverId, item])));
      }
      if (pfOut.status === 'fulfilled') {
        setPreflightById(new Map(pfOut.value.items.map((item) => [item.serverId, item])));
      }
      setSettledKey(loadKey);
    });
    return () => {
      controller.abort();
    };
  }, [api, loadKey, normalizedWs, setCliSyncById, setErrorText, setPreflightById, setRegistry, setSettledKey]);
}

function summarizeQuickConnect(
  registry: ConsoleMcpRegistryResponse | null,
  preflightById: ReadonlyMap<string, McpServerPreflightItem>,
  normalizedWs: string | null,
) {
  const all = registry?.servers ?? [];
  const scopedServers = all.filter((s) => s.scope === 'global' || serverMatchesWorkspace(s, normalizedWs));
  const registeredIds = new Set(all.map((s) => s.serverId));
  const unregisteredCandidates = (registry?.discoveredCandidates ?? []).filter(
    (c) => c.importable && !registeredIds.has(c.serverId),
  );
  const connectedCount = scopedServers.filter(
    (s) => s.enabled && preflightById.get(s.serverId)?.status === 'ready',
  ).length;
  const errorCount = scopedServers.filter((s) => {
    const status = preflightById.get(s.serverId)?.status;
    return status === 'unavailable' || status === 'unverified' || status === 'auth_pending';
  }).length;
  return { scopedServers, unregisteredCandidates, connectedCount, errorCount };
}

async function importSingleCandidate(params: {
  readonly api: ResolvedMcpQuickApi;
  readonly candidate: DiscoveredMcpCandidateItem;
  readonly targetClis: readonly McpCliEngineTarget[];
  readonly normalizedWs: string | null;
  readonly setRegistry: Dispatch<SetStateAction<ConsoleMcpRegistryResponse | null>>;
  readonly setCliSyncById: Dispatch<SetStateAction<ReadonlyMap<string, McpServerCliSyncStatusItem>>>;
}): Promise<void> {
  const useWs = params.candidate.source === 'workspace_config' && params.normalizedWs !== null;
  const req = buildCandidateImportRequest(
    params.candidate,
    params.candidate.suggestedAccessClass,
    useWs ? 'workspace' : 'global',
    useWs ? [params.normalizedWs] : [],
  );
  params.setRegistry(await params.api.upsertServer(req));
  if (params.targetClis.length > 0) {
    const overview = await params.api.syncCliTargets(req.serverId, {
      connectClis: params.targetClis,
      disconnectClis: [],
      workspaceId: params.normalizedWs,
    });
    params.setCliSyncById(new Map(overview.servers.map((item) => [item.serverId, item])));
  }
}

export function useMcpQuickConnect({
  open,
  workspaceId,
  client,
  gatewayUrl,
  online = true,
}: UseMcpQuickConnectParams) {
  const api = useMemo(() => resolveMcpQuickApi(client, gatewayUrl), [client, gatewayUrl]);
  const normalizedWs = workspaceId?.trim() || null;
  const [registry, setRegistry] = useState<ConsoleMcpRegistryResponse | null>(null);
  const [preflightById, setPreflightById] = useState<ReadonlyMap<string, McpServerPreflightItem>>(
    () => new Map(),
  );
  const [cliSyncById, setCliSyncById] = useState<ReadonlyMap<string, McpServerCliSyncStatusItem>>(
    () => new Map(),
  );
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [syncingCliKey, setSyncingCliKey] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadKey = open && online ? `${normalizedWs ?? 'global'}:${String(refreshNonce)}` : null;
  useMcpQuickLoader({
    api, loadKey, normalizedWs,
    setRegistry, setCliSyncById, setPreflightById, setErrorText, setSettledKey,
  });

  const refreshAll = useCallback((): void => { setRefreshNonce((prev) => prev + 1); }, []);

  const syncClis = useCallback(
    async (
      serverId: string,
      keySuffix: string,
      connectClis: readonly McpCliEngineTarget[],
      disconnectClis: readonly McpCliEngineTarget[],
    ): Promise<void> => {
      setSyncingCliKey(`${serverId}:${keySuffix}`);
      setErrorText(null);
      try {
        const overview = await api.syncCliTargets(serverId, {
          connectClis, disconnectClis, workspaceId: normalizedWs,
        });
        setCliSyncById(new Map(overview.servers.map((item) => [item.serverId, item])));
      } catch (error: unknown) {
        setErrorText(error instanceof Error ? error.message : String(error));
      } finally {
        setSyncingCliKey(null);
      }
    },
    [api, normalizedWs],
  );

  const runMutation = useCallback(async (action: () => Promise<void>): Promise<boolean> => {
    setBusy(true);
    setErrorText(null);
    try {
      await action();
      setRefreshNonce((prev) => prev + 1);
      return true;
    } catch (error: unknown) {
      setErrorText(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  const summary = useMemo(
    () => summarizeQuickConnect(registry, preflightById, normalizedWs),
    [normalizedWs, preflightById, registry],
  );

  return {
    ...summary,
    preflightById,
    cliSyncById,
    loading: loadKey !== null && settledKey !== loadKey,
    hasLoaded: settledKey !== null,
    busy,
    syncingCliKey,
    errorText,
    refreshAll,
    toggleServerEnabled: (server: ConsoleMcpServerItem) =>
      runMutation(async () => { setRegistry(await api.upsertServer(buildToggleEnabledRequest(server))); }),
    toggleServerCli: (serverId: string, cli: McpCliEngineTarget, nextConnected: boolean) =>
      syncClis(serverId, cli, nextConnected ? [cli] : [], nextConnected ? [] : [cli]),
    connectAllClis: (serverId: string) => syncClis(serverId, 'all', ALL_MCP_CLI_TARGETS, []),
    importCandidate: (candidate: DiscoveredMcpCandidateItem, targetClis: readonly McpCliEngineTarget[]) =>
      runMutation(() => importSingleCandidate({ api, candidate, targetClis, normalizedWs, setRegistry, setCliSyncById })),
    bulkImportCandidates: (targetClis: readonly McpCliEngineTarget[]) =>
      runMutation(async () => {
        for (const candidate of summary.unregisteredCandidates) {
          await importSingleCandidate({ api, candidate, targetClis, normalizedWs, setRegistry, setCliSyncById });
        }
      }),
    quickConnectDrafts: (
      drafts: readonly ParsedQuickMcpDraft[],
      accessClass: McpAccessClass,
      targetClis: readonly McpCliEngineTarget[],
    ) =>
      runMutation(async () => {
        for (const draft of drafts) {
          const req = buildQuickDraftUpsertRequest(draft, accessClass, 'global', normalizedWs);
          setRegistry(await api.upsertServer(req));
          if (targetClis.length > 0) {
            const overview = await api.syncCliTargets(req.serverId, {
              connectClis: targetClis, disconnectClis: [], workspaceId: normalizedWs,
            });
            setCliSyncById(new Map(overview.servers.map((item) => [item.serverId, item])));
          }
        }
      }),
  };
}
