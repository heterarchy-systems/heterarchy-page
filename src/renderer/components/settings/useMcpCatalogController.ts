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
  buildDefaultMcpForm,
  buildToggleEnabledRequest,
  fetchDiscoveryCandidatesSafely,
  fetchMcpCatalogBundle,
  mcpFilterMatchesServer,
  resolveInitialMcpFilter,
  validateMcpFormDraft,
  type McpCatalogClient,
  type McpCatalogDefaultScopeFilter,
  type McpCatalogFormState,
  type McpCatalogLoadBundle,
  type McpCatalogScopeFilter,
} from './mcpCatalogValidation';

export interface UseMcpCatalogControllerParams {
  readonly active: boolean;
  readonly client: McpCatalogClient | undefined;
  readonly gatewayHealth: GatewayHealthTone;
  readonly activeWorkspaceId: string | null | undefined;
  readonly defaultScopeFilter: McpCatalogDefaultScopeFilter | undefined;
  readonly t: TFunction;
}

export function useMcpCatalogController({
  active,
  client,
  gatewayHealth,
  activeWorkspaceId,
  defaultScopeFilter,
  t,
}: UseMcpCatalogControllerParams) {
  const [registry, setRegistry] = useState<ConsoleMcpRegistryResponse | null>(null);
  const [discovered, setDiscovered] = useState<readonly DiscoveredMcpCandidateItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [scopeFilter, setScopeFilter] = useState<McpCatalogScopeFilter>(() =>
    resolveInitialMcpFilter(defaultScopeFilter, activeWorkspaceId),
  );
  const [form, setForm] = useState<McpCatalogFormState>(() =>
    buildDefaultMcpForm(defaultScopeFilter, activeWorkspaceId),
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [previewRole, setPreviewRole] = useState<McpRoleScopeTarget>('RESEARCHER');
  const [previewWorkspaceId, setPreviewWorkspaceId] = useState<string>(activeWorkspaceId ?? '');
  const [mountPreview, setMountPreview] = useState<ResolveMcpRoleMountResponse | null>(null);
  const [syncedContext, setSyncedContext] = useState({ activeWorkspaceId, defaultScopeFilter });

  if (
    activeWorkspaceId !== syncedContext.activeWorkspaceId ||
    defaultScopeFilter !== syncedContext.defaultScopeFilter
  ) {
    setSyncedContext({ activeWorkspaceId, defaultScopeFilter });
    setPreviewWorkspaceId(activeWorkspaceId ?? '');
    if (editingId === null) setForm(buildDefaultMcpForm(defaultScopeFilter, activeWorkspaceId));
    if (scopeFilter === 'active_workspace' && (activeWorkspaceId?.trim().length ?? 0) === 0) {
      setScopeFilter('all');
    }
  }

  const applyBundle = useCallback((bundle: McpCatalogLoadBundle): void => {
    if (bundle.registry !== null) setRegistry(bundle.registry);
    setErrorText(bundle.registryError);
    if (bundle.candidates !== null) setDiscovered(bundle.candidates);
    setDiscoverError(bundle.discoveryError);
  }, []);

  const loadCatalogAndDiscovery = useCallback(async (): Promise<void> => {
    if (gatewayHealth !== 'online') return;
    if (!client?.listMcpRegistry && !client?.discoverMcpCandidates) return;
    setLoading(true);
    try {
      applyBundle(
        await fetchMcpCatalogBundle({ client, activeWorkspaceId, fallbackError: t('errors.unknownGateway') }),
      );
    } finally {
      setLoading(false);
    }
  }, [activeWorkspaceId, applyBundle, client, gatewayHealth, t]);

  useEffect(() => {
    if (!active || gatewayHealth !== 'online') return undefined;
    if (!client?.listMcpRegistry && !client?.discoverMcpCandidates) return undefined;
    const controller = new AbortController();
    void fetchMcpCatalogBundle({
      client,
      activeWorkspaceId,
      fallbackError: t('errors.unknownGateway'),
      signal: controller.signal,
    }).then((bundle) => {
      if (!controller.signal.aborted) applyBundle(bundle);
    });
    return () => controller.abort();
  }, [active, activeWorkspaceId, applyBundle, client, gatewayHealth, t]);

  const runAction = async (action: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setErrorText(null);
    try {
      await action();
    } catch (error: unknown) {
      setErrorText(error instanceof Error ? error.message : t('errors.unknownGateway'));
    } finally {
      setBusy(false);
    }
  };

  const syncDiscoveryAfterMutation = async (): Promise<void> => {
    const candidates = await fetchDiscoveryCandidatesSafely(client, activeWorkspaceId);
    if (candidates !== null) {
      setDiscovered(candidates);
      setDiscoverError(null);
    }
  };

  const handleUpsert = async (req: UpsertMcpRegistryServerRequest, resetAfter: boolean): Promise<void> => {
    const upsert = client?.upsertMcpRegistryServer;
    if (!upsert || gatewayHealth !== 'online') return;
    await runAction(async () => {
      setRegistry(await upsert.call(client, req));
      if (resetAfter) {
        setForm(buildDefaultMcpForm(defaultScopeFilter, activeWorkspaceId));
        setEditingId(null);
      }
      const nextScope = req.scope ?? 'global';
      if (!mcpFilterMatchesServer(scopeFilter, nextScope, req.workspaceIds ?? [], activeWorkspaceId)) {
        setScopeFilter(nextScope === 'global' ? 'global' : 'workspace_only');
      }
      await syncDiscoveryAfterMutation();
    });
  };

  const handleSave = async (): Promise<void> => {
    const validated = validateMcpFormDraft(form, t);
    if (!validated.ok) {
      setErrorText(validated.error);
      return;
    }
    await handleUpsert(validated.request, true);
  };

  const handleDelete = async (serverId: string): Promise<void> => {
    const del = client?.deleteMcpRegistryServer;
    if (!del || gatewayHealth !== 'online') return;
    await runAction(async () => {
      setRegistry(await del.call(client, serverId));
      if (editingId === serverId) {
        setEditingId(null);
        setForm(buildDefaultMcpForm(defaultScopeFilter, activeWorkspaceId));
      }
      await syncDiscoveryAfterMutation();
    });
  };

  const handlePreviewRoleMount = async (): Promise<void> => {
    const resolveMount = client?.resolveMcpRoleMount;
    if (!resolveMount || gatewayHealth !== 'online') return;
    await runAction(async () => {
      const wsId = previewWorkspaceId.trim();
      setMountPreview(await resolveMount.call(client, { role: previewRole, workspaceId: wsId || null }));
    });
  };

  const initialPending = active && gatewayHealth === 'online' && registry === null && errorText === null && Boolean(client?.listMcpRegistry);

  return {
    registry, discovered, loading: loading || initialPending, discoverError, scopeFilter, setScopeFilter,
    form, setForm, editingId, setEditingId, busy, errorText, setErrorText,
    previewRole, setPreviewRole, previewWorkspaceId, setPreviewWorkspaceId, mountPreview,
    loadCatalogAndDiscovery, handleUpsert, handleSave, handleDelete, handlePreviewRoleMount,
    handleToggleEnabled: (s: ConsoleMcpServerItem) => handleUpsert(buildToggleEnabledRequest(s), false),
    resetForm: () => {
      setEditingId(null);
      setForm(buildDefaultMcpForm(defaultScopeFilter, activeWorkspaceId));
    },
  };
}
