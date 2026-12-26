import { useCallback, useEffect, useState } from 'react';
import {
  ALL_MCP_CLI_TARGETS,
  type McpCliEngineTarget,
  type McpCliSyncOverviewResponse,
  type McpRegistryPreflightResponse,
  type McpServerCliSyncStatusItem,
  type McpServerPreflightItem,
} from '../../api/types';
import type { GatewayHealthTone } from '../rail/LeftIconRail';
import type { McpCatalogClient } from './mcpCatalogDataOps';

export interface UseMcpPreflightAndCliSyncParams {
  readonly active: boolean;
  readonly client: McpCatalogClient | undefined;
  readonly gatewayHealth: GatewayHealthTone;
  readonly workspaceId: string | null | undefined;
  readonly catalogProfileHash: string | null | undefined;
  readonly onError?: ((message: string) => void) | undefined;
}

export interface UseMcpPreflightAndCliSyncResult {
  readonly preflightById: ReadonlyMap<string, McpServerPreflightItem>;
  readonly preflightLoading: boolean;
  readonly preflightAvailable: boolean;
  readonly runPreflightAll: () => Promise<void>;
  readonly cliSyncById: ReadonlyMap<string, McpServerCliSyncStatusItem>;
  readonly cliSyncAvailable: boolean;
  readonly syncingCliKey: string | null;
  readonly toggleServerCliTarget: (
    serverId: string,
    cli: McpCliEngineTarget,
    nextConnected: boolean,
  ) => Promise<void>;
  readonly syncAllClisForServer: (serverId: string) => Promise<void>;
  readonly connectClisForServer: (
    serverId: string,
    clis: readonly McpCliEngineTarget[],
  ) => Promise<void>;
}

function indexPreflightItems(
  response: McpRegistryPreflightResponse,
): ReadonlyMap<string, McpServerPreflightItem> {
  return new Map(response.items.map((item) => [item.serverId, item]));
}

function indexCliSyncItems(
  response: McpCliSyncOverviewResponse,
): ReadonlyMap<string, McpServerCliSyncStatusItem> {
  return new Map(response.servers.map((item) => [item.serverId, item]));
}

export function useMcpPreflightAndCliSync({
  active,
  client,
  gatewayHealth,
  workspaceId,
  catalogProfileHash,
  onError,
}: UseMcpPreflightAndCliSyncParams): UseMcpPreflightAndCliSyncResult {
  const [preflightById, setPreflightById] = useState<ReadonlyMap<string, McpServerPreflightItem>>(
    () => new Map(),
  );
  const [cliSyncById, setCliSyncById] = useState<ReadonlyMap<string, McpServerCliSyncStatusItem>>(
    () => new Map(),
  );
  const [manualPreflightLoading, setManualPreflightLoading] = useState(false);
  const [settledAutoKey, setSettledAutoKey] = useState<string | null>(null);
  const [syncingCliKey, setSyncingCliKey] = useState<string | null>(null);

  const normalizedWorkspaceId = workspaceId?.trim() || null;
  const preflightAvailable = client?.preflightMcpRegistry !== undefined;
  const cliSyncAvailable = client?.syncMcpServerCliTargets !== undefined;
  const autoKey =
    active && gatewayHealth === 'online'
      ? `${normalizedWorkspaceId ?? 'global'}:${catalogProfileHash ?? 'init'}`
      : null;

  useEffect(() => {
    if (autoKey === null) return undefined;
    const preflightFn = client?.preflightMcpRegistry;
    const cliStatusFn = client?.fetchMcpCliSyncStatus;
    if (preflightFn === undefined && cliStatusFn === undefined) return undefined;

    const controller = new AbortController();
    const preflightPromise =
      preflightFn !== undefined
        ? preflightFn.call(client, { workspaceId: normalizedWorkspaceId }, controller.signal)
        : null;
    const cliPromise =
      cliStatusFn !== undefined
        ? cliStatusFn.call(client, normalizedWorkspaceId, controller.signal)
        : null;

    void Promise.allSettled([preflightPromise, cliPromise]).then(([pfOut, cliOut]) => {
      if (controller.signal.aborted) return;
      if (pfOut.status === 'fulfilled' && pfOut.value !== null) {
        setPreflightById(indexPreflightItems(pfOut.value));
      }
      if (cliOut.status === 'fulfilled' && cliOut.value !== null) {
        setCliSyncById(indexCliSyncItems(cliOut.value));
      }
      setSettledAutoKey(autoKey);
    });

    return () => {
      controller.abort();
    };
  }, [autoKey, client, normalizedWorkspaceId]);

  const runPreflightAll = useCallback(async (): Promise<void> => {
    const preflightFn = client?.preflightMcpRegistry;
    if (preflightFn === undefined || gatewayHealth !== 'online') return;
    setManualPreflightLoading(true);
    try {
      const response = await preflightFn.call(client, { workspaceId: normalizedWorkspaceId });
      setPreflightById(indexPreflightItems(response));
    } catch (error: unknown) {
      onError?.(error instanceof Error ? error.message : String(error));
    } finally {
      setManualPreflightLoading(false);
    }
  }, [client, gatewayHealth, normalizedWorkspaceId, onError]);

  const applyCliSync = useCallback(
    async (
      serverId: string,
      keySuffix: string,
      connectClis: readonly McpCliEngineTarget[],
      disconnectClis: readonly McpCliEngineTarget[],
    ): Promise<void> => {
      const syncFn = client?.syncMcpServerCliTargets;
      if (syncFn === undefined || gatewayHealth !== 'online') return;
      setSyncingCliKey(`${serverId}:${keySuffix}`);
      try {
        const overview = await syncFn.call(client, serverId, {
          connectClis,
          disconnectClis,
          workspaceId: normalizedWorkspaceId,
        });
        setCliSyncById(indexCliSyncItems(overview));
      } catch (error: unknown) {
        onError?.(error instanceof Error ? error.message : String(error));
      } finally {
        setSyncingCliKey(null);
      }
    },
    [client, gatewayHealth, normalizedWorkspaceId, onError],
  );

  const toggleServerCliTarget = useCallback(
    async (serverId: string, cli: McpCliEngineTarget, nextConnected: boolean): Promise<void> => {
      await applyCliSync(
        serverId,
        cli,
        nextConnected ? [cli] : [],
        nextConnected ? [] : [cli],
      );
    },
    [applyCliSync],
  );

  const syncAllClisForServer = useCallback(
    async (serverId: string): Promise<void> => {
      await applyCliSync(serverId, 'all', ALL_MCP_CLI_TARGETS, []);
    },
    [applyCliSync],
  );

  const connectClisForServer = useCallback(
    async (serverId: string, clis: readonly McpCliEngineTarget[]): Promise<void> => {
      if (clis.length === 0) return;
      await applyCliSync(serverId, 'all', clis, []);
    },
    [applyCliSync],
  );

  const autoPending = preflightAvailable && autoKey !== null && settledAutoKey !== autoKey;

  return {
    preflightById,
    preflightLoading: manualPreflightLoading || autoPending,
    preflightAvailable,
    runPreflightAll,
    cliSyncById,
    cliSyncAvailable,
    syncingCliKey,
    toggleServerCliTarget,
    syncAllClisForServer,
    connectClisForServer,
  };
}
