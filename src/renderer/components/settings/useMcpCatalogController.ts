import { useCallback, useEffect, useState } from 'react';
import type { TFunction } from 'i18next';
import type {
  ConsoleMcpRegistryResponse,
  ConsoleMcpServerItem,
  DiscoveredMcpCandidateItem,
  McpRoleScopeTarget,
  ResolveMcpRoleMountResponse,
  UpsertMcpRegistryServerRequest,
} from '../../api/types';
import type { GatewayHealthTone } from '../rail/LeftIconRail';
import {
  buildProjectUnbindRequest,
  buildToggleEnabledRequest,
  fetchDiscoveryCandidatesSafely,
  fetchMcpCatalogBundle,
  type McpCatalogClient,
  type McpCatalogLoadBundle,
  type McpCatalogScopeMode,
} from './mcpCatalogDataOps';
import {
  buildModeDefaultMcpForm,
  enforceModeOnFormDraft,
  validateMcpFormDraft,
  type McpCatalogFormState,
} from './mcpCatalogValidation';

export interface UseMcpCatalogControllerParams {
  readonly active: boolean;
  readonly scopeMode: McpCatalogScopeMode;
  readonly client: McpCatalogClient | undefined;
  readonly gatewayHealth: GatewayHealthTone;
  readonly activeWorkspaceId: string | null | undefined;
  readonly t: TFunction;
}

function useMcpCatalogInitialFetch(params: {
  readonly active: boolean;
  readonly client: McpCatalogClient | undefined;
  readonly gatewayHealth: GatewayHealthTone;
  readonly discoverWorkspaceId: string | null | undefined;
  readonly applyBundle: (bundle: McpCatalogLoadBundle) => void;
  readonly fallbackError: string;
}): void {
  const { active, client, gatewayHealth, discoverWorkspaceId, applyBundle, fallbackError } = params;
  useEffect(() => {
    if (!active || gatewayHealth !== 'online') return undefined;
    if (!client?.listMcpRegistry && !client?.discoverMcpCandidates) return undefined;
    const controller = new AbortController();
    void fetchMcpCatalogBundle({
      client,
      discoverWorkspaceId,
      fallbackError,
      signal: controller.signal,
    }).then((bundle) => {
      if (!controller.signal.aborted) applyBundle(bundle);
    });
    return () => controller.abort();
  }, [active, applyBundle, client, discoverWorkspaceId, fallbackError, gatewayHealth]);
}

export function useMcpCatalogController({
  active,
  scopeMode,
  client,
  gatewayHealth,
  activeWorkspaceId,
  t,
}: UseMcpCatalogControllerParams) {
  const [registry, setRegistry] = useState<ConsoleMcpRegistryResponse | null>(null);
  const [discovered, setDiscovered] = useState<readonly DiscoveredMcpCandidateItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [form, setForm] = useState<McpCatalogFormState>(() =>
    buildModeDefaultMcpForm(scopeMode, activeWorkspaceId),
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [previewRole, setPreviewRole] = useState<McpRoleScopeTarget>('RESEARCHER');
  const [mountPreview, setMountPreview] = useState<ResolveMcpRoleMountResponse | null>(null);
  const [syncedContext, setSyncedContext] = useState({ scopeMode, activeWorkspaceId });

  if (scopeMode !== syncedContext.scopeMode || activeWorkspaceId !== syncedContext.activeWorkspaceId) {
    setSyncedContext({ scopeMode, activeWorkspaceId });
    setMountPreview(null);
    setEditingId(null);
    setForm(buildModeDefaultMcpForm(scopeMode, activeWorkspaceId));
    setErrorText(null);
  }

  const discoverWorkspaceId = scopeMode === 'project' ? activeWorkspaceId : undefined;
  const fallbackError = t('errors.unknownGateway');

  const applyBundle = useCallback((bundle: McpCatalogLoadBundle): void => {
    if (bundle.registry !== null) setRegistry(bundle.registry);
    setErrorText(bundle.registryError);
    if (bundle.candidates !== null) setDiscovered(bundle.candidates);
    setDiscoverError(bundle.discoveryError);
  }, []);

  useMcpCatalogInitialFetch({
    active,
    client,
    gatewayHealth,
    discoverWorkspaceId,
    applyBundle,
    fallbackError,
  });

  const loadCatalogAndDiscovery = useCallback(async (): Promise<void> => {
    if (gatewayHealth !== 'online') return;
    if (!client?.listMcpRegistry && !client?.discoverMcpCandidates) return;
    setLoading(true);
    try {
      applyBundle(await fetchMcpCatalogBundle({ client, discoverWorkspaceId, fallbackError }));
    } finally {
      setLoading(false);
    }
  }, [applyBundle, client, discoverWorkspaceId, fallbackError, gatewayHealth]);

  const runAction = async (action: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setErrorText(null);
    try {
      await action();
    } catch (error: unknown) {
      setErrorText(error instanceof Error ? error.message : fallbackError);
    } finally {
      setBusy(false);
    }
  };

  const syncDiscoveryAfterMutation = async (): Promise<void> => {
    const candidates = await fetchDiscoveryCandidatesSafely(client, discoverWorkspaceId);
    if (candidates !== null) {
      setDiscovered(candidates);
      setDiscoverError(null);
    }
  };

  const resetForm = (): void => {
    setEditingId(null);
    setForm(buildModeDefaultMcpForm(scopeMode, activeWorkspaceId));
  };

  const handleUpsert = async (
    req: UpsertMcpRegistryServerRequest,
    resetAfter: boolean,
  ): Promise<void> => {
    const upsert = client?.upsertMcpRegistryServer;
    if (!upsert || gatewayHealth !== 'online') return;
    await runAction(async () => {
      setRegistry(await upsert.call(client, req));
      if (resetAfter) resetForm();
      await syncDiscoveryAfterMutation();
    });
  };

  const handleSave = async (): Promise<void> => {
    const validated = validateMcpFormDraft(
      enforceModeOnFormDraft(form, scopeMode, activeWorkspaceId),
      t,
    );
    if (!validated.ok) {
      setErrorText(validated.error);
      return;
    }
    await handleUpsert(validated.request, true);
  };

  const handleDeleteOrUnbind = async (server: ConsoleMcpServerItem): Promise<void> => {
    if (gatewayHealth !== 'online') return;
    const trimmedWs = activeWorkspaceId?.trim() ?? '';
    const unbindReq =
      scopeMode === 'project' && trimmedWs.length > 0
        ? buildProjectUnbindRequest(server, trimmedWs)
        : null;
    if (unbindReq !== null) {
      await handleUpsert(unbindReq, editingId === server.serverId);
      return;
    }
    const del = client?.deleteMcpRegistryServer;
    if (!del) return;
    await runAction(async () => {
      setRegistry(await del.call(client, server.serverId));
      if (editingId === server.serverId) resetForm();
      await syncDiscoveryAfterMutation();
    });
  };

  const handlePreviewRoleMount = async (): Promise<void> => {
    const resolveMount = client?.resolveMcpRoleMount;
    if (!resolveMount || gatewayHealth !== 'online') return;
    const previewWorkspaceId = scopeMode === 'project' ? activeWorkspaceId?.trim() || null : null;
    await runAction(async () => {
      setMountPreview(
        await resolveMount.call(client, { role: previewRole, workspaceId: previewWorkspaceId }),
      );
    });
  };

  const initialPending =
    active && gatewayHealth === 'online' && registry === null && errorText === null && Boolean(client?.listMcpRegistry);

  return {
    registry, discovered, loading: loading || initialPending, discoverError,
    form, setForm, editingId, setEditingId, busy, errorText, setErrorText,
    previewRole, setPreviewRole, mountPreview,
    loadCatalogAndDiscovery, handleUpsert, handleSave, handleDeleteOrUnbind, handlePreviewRoleMount,
    handleToggleEnabled: (s: ConsoleMcpServerItem) => handleUpsert(buildToggleEnabledRequest(s), false),
    resetForm,
  };
}
