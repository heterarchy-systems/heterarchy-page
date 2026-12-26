import { useCallback, useEffect, useState } from 'react';
import type { TFunction } from 'i18next';
import {
  ALL_MCP_CLI_TARGETS,
  type ConsoleMcpRegistryResponse,
  type DiscoveredMcpCandidateItem,
  type McpCliEngineTarget,
  type McpRoleScopeTarget,
  type ResolveMcpRoleMountResponse,
} from '../../api/types';
import type { GatewayHealthTone } from '../rail/LeftIconRail';
import {
  changesMcpPinnedToolTarget,
  fetchMcpCatalogBundle,
  type McpCatalogClient,
  type McpCatalogLoadBundle,
  type McpCatalogScopeMode,
} from './mcpCatalogDataOps';
import { createMcpCatalogActions } from './mcpCatalogActions';
import {
  buildModeDefaultMcpForm,
  enforceModeOnFormDraft,
  validateMcpFormDraft,
  type McpCatalogFormState,
} from './mcpCatalogValidation';
import { useMcpPreflightAndCliSync } from './useMcpPreflightAndCliSync';
import { useScopeSignal } from '../../hooks/useScopeSignal';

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
  const [selectedFormClis, setSelectedFormClis] = useState<readonly McpCliEngineTarget[]>(ALL_MCP_CLI_TARGETS);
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
  const editingServer = editingId === null
    ? undefined
    : registry?.servers.find((server) => server.serverId === editingId);
  const effectiveForm = form.pendingUnbind
    ? form
    : enforceModeOnFormDraft(form, scopeMode, activeWorkspaceId);
  const validatedForm = validateMcpFormDraft(effectiveForm, t);
  const pinnedToolsReviewRequired =
    editingServer !== undefined &&
    editingServer.pinnedTools.length > 0 &&
    validatedForm.ok &&
    changesMcpPinnedToolTarget(editingServer, validatedForm.request);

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

  const scopeSignal = useScopeSignal(client, discoverWorkspaceId);
  const loadCatalogAndDiscovery = useCallback(async (): Promise<void> => {
    if (gatewayHealth !== 'online') return;
    if (!client?.listMcpRegistry && !client?.discoverMcpCandidates) return;
    setLoading(true);
    try {
      const signal = scopeSignal();
      const bundle = await fetchMcpCatalogBundle({ client, discoverWorkspaceId, fallbackError, signal });
      if (signal?.aborted !== true) applyBundle(bundle);
    } finally {
      setLoading(false);
    }
  }, [applyBundle, client, discoverWorkspaceId, fallbackError, gatewayHealth, scopeSignal]);

  const preflight = useMcpPreflightAndCliSync({
    active,
    client,
    gatewayHealth,
    workspaceId: discoverWorkspaceId,
    catalogProfileHash: registry?.catalogProfileHash ?? null,
    onError: setErrorText,
  });

  const actions = createMcpCatalogActions({
    client,
    gatewayHealth,
    registry,
    setRegistry,
    setDiscovered,
    setDiscoverError,
    setBusy,
    setErrorText,
    setForm,
    setEditingId,
    setMountPreview,
    scopeMode,
    activeWorkspaceId,
    discoverWorkspaceId,
    fallbackError,
    previewRole,
    form,
    effectiveForm,
    editingId,
    pinnedToolsReviewRequired,
    selectedFormClis,
    connectClisForServer: preflight.cliSyncAvailable ? preflight.connectClisForServer : undefined,
    t,
  });

  const initialPending =
    active && gatewayHealth === 'online' && registry === null && errorText === null && Boolean(client?.listMcpRegistry);

  return {
    registry, discovered, loading: loading || initialPending, discoverError,
    form, setForm, editingId, setEditingId, busy, errorText, setErrorText,
    previewRole, setPreviewRole, mountPreview,
    selectedFormClis, setSelectedFormClis,
    preflight,
    loadCatalogAndDiscovery,
    ...actions,
    pinnedToolsReviewRequired,
  };
}
