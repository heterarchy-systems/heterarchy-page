import type { Dispatch, SetStateAction } from 'react';
import type { TFunction } from 'i18next';
import type {
  ConsoleMcpRegistryResponse,
  ConsoleMcpServerItem,
  DiscoveredMcpCandidateItem,
  McpAccessClass,
  McpCliEngineTarget,
  McpRoleScopeTarget,
  ResolveMcpRoleMountResponse,
  UpsertMcpRegistryServerRequest,
} from '../../api/types';
import type { GatewayHealthTone } from '../rail/LeftIconRail';
import {
  executeBulkImportCandidates,
  executeQuickConnectDrafts,
} from './mcpCatalogBatchActions';
import {
  buildProjectUnbindRequest,
  buildToggleEnabledRequest,
  changesMcpPinnedToolTarget,
  fetchDiscoveryCandidatesSafely,
  type McpCatalogClient,
  type McpCatalogScopeMode,
} from './mcpCatalogDataOps';
import type { ParsedQuickMcpDraft } from './mcpQuickPasteParser';
import {
  buildModeDefaultMcpForm,
  serverToMcpForm,
  validateMcpFormDraft,
  type McpCatalogFormState,
} from './mcpCatalogValidation';
import { describeError } from '../../api/gatewayErrors';

interface McpCatalogActionParams {
  readonly client: McpCatalogClient | undefined;
  readonly gatewayHealth: GatewayHealthTone;
  readonly registry: ConsoleMcpRegistryResponse | null;
  readonly setRegistry: Dispatch<SetStateAction<ConsoleMcpRegistryResponse | null>>;
  readonly setDiscovered: Dispatch<SetStateAction<readonly DiscoveredMcpCandidateItem[]>>;
  readonly setDiscoverError: Dispatch<SetStateAction<string | null>>;
  readonly setBusy: Dispatch<SetStateAction<boolean>>;
  readonly setErrorText: Dispatch<SetStateAction<string | null>>;
  readonly setForm: Dispatch<SetStateAction<McpCatalogFormState>>;
  readonly setEditingId: Dispatch<SetStateAction<string | null>>;
  readonly setMountPreview: Dispatch<SetStateAction<ResolveMcpRoleMountResponse | null>>;
  readonly scopeMode: McpCatalogScopeMode;
  readonly activeWorkspaceId: string | null | undefined;
  readonly discoverWorkspaceId: string | null | undefined;
  readonly fallbackError: string;
  readonly previewRole: McpRoleScopeTarget;
  readonly form: McpCatalogFormState;
  readonly effectiveForm: McpCatalogFormState;
  readonly editingId: string | null;
  readonly pinnedToolsReviewRequired: boolean;
  readonly selectedFormClis: readonly McpCliEngineTarget[];
  readonly connectClisForServer?:
    | ((serverId: string, clis: readonly McpCliEngineTarget[]) => Promise<void>)
    | undefined;
  readonly t: TFunction;
}

export interface McpCatalogActionHandlers {
  readonly handleUpsert: (
    request: UpsertMcpRegistryServerRequest,
    resetAfter: boolean,
    reviewedPinsForTarget?: boolean,
    connectClis?: readonly McpCliEngineTarget[],
  ) => Promise<void>;
  readonly handleSave: () => Promise<void>;
  readonly handleQuickConnect: (
    drafts: readonly ParsedQuickMcpDraft[],
    accessClass: McpAccessClass,
    targetClis: readonly McpCliEngineTarget[],
  ) => Promise<boolean>;
  readonly handleBulkImportCandidates: (
    candidates: readonly DiscoveredMcpCandidateItem[],
    accessByKey: Readonly<Record<string, McpAccessClass>>,
    targetClis: readonly McpCliEngineTarget[],
  ) => Promise<void>;
  readonly handleDeleteOrUnbind: (server: ConsoleMcpServerItem) => Promise<void>;
  readonly handlePreviewRoleMount: () => Promise<void>;
  readonly handleToggleEnabled: (server: ConsoleMcpServerItem) => Promise<void>;
  readonly handleSyncPins: (serverId: string) => Promise<void>;
  readonly resetForm: () => void;
}

function buildSyncPinsHandler(params: {
  readonly client: McpCatalogClient | undefined;
  readonly gatewayHealth: GatewayHealthTone;
  readonly editingId: string | null;
  readonly runAction: (action: () => Promise<void>) => Promise<void>;
  readonly setRegistry: Dispatch<SetStateAction<ConsoleMcpRegistryResponse | null>>;
  readonly setForm: Dispatch<SetStateAction<McpCatalogFormState>>;
}): (serverId: string) => Promise<void> {
  return async (serverId: string): Promise<void> => {
    const syncPins = params.client?.syncMcpRegistryServerPins;
    if (!syncPins || params.gatewayHealth !== 'online') return;
    await params.runAction(async () => {
      const updated = await syncPins.call(params.client, serverId);
      params.setRegistry(updated);
      const refreshed = updated.servers.find((item) => item.serverId === serverId);
      if (refreshed !== undefined && params.editingId === serverId) {
        params.setForm((previous) => ({
          ...previous,
          pinnedTools: [...refreshed.pinnedTools],
          pinnedToolsTouched: false,
          reviewedPinsForTarget: false,
        }));
      }
    });
  };
}

function buildBatchActionHandlers(params: {
  readonly client: McpCatalogClient | undefined;
  readonly gatewayHealth: GatewayHealthTone;
  readonly registry: ConsoleMcpRegistryResponse | null;
  readonly scopeMode: McpCatalogScopeMode;
  readonly activeWorkspaceId: string | null | undefined;
  readonly setRegistry: Dispatch<SetStateAction<ConsoleMcpRegistryResponse | null>>;
  readonly connectClisForServer?:
    | ((serverId: string, clis: readonly McpCliEngineTarget[]) => Promise<void>)
    | undefined;
  readonly syncDiscoveryAfterMutation: () => Promise<void>;
  readonly runAction: (action: () => Promise<void>) => Promise<void>;
}): Pick<McpCatalogActionHandlers, 'handleQuickConnect' | 'handleBulkImportCandidates'> {
  return {
    handleQuickConnect: async (drafts, accessClass, targetClis): Promise<boolean> => {
      if (!params.client?.upsertMcpRegistryServer || params.gatewayHealth !== 'online') return false;
      let succeeded = false;
      const client = params.client;
      await params.runAction(async () => {
        await executeQuickConnectDrafts({
          client,
          drafts,
          accessClass,
          targetClis,
          scopeMode: params.scopeMode,
          activeWorkspaceId: params.activeWorkspaceId,
          setRegistry: params.setRegistry,
          connectClisForServer: params.connectClisForServer,
          syncDiscoveryAfterMutation: params.syncDiscoveryAfterMutation,
        });
        succeeded = true;
      });
      return succeeded;
    },
    handleBulkImportCandidates: async (candidates, accessByKey, targetClis): Promise<void> => {
      if (!params.client?.upsertMcpRegistryServer || params.gatewayHealth !== 'online') return;
      const client = params.client;
      await params.runAction(async () => {
        await executeBulkImportCandidates({
          client,
          candidates,
          registeredServers: params.registry?.servers ?? [],
          accessByKey,
          targetClis,
          scopeMode: params.scopeMode,
          activeWorkspaceId: params.activeWorkspaceId,
          setRegistry: params.setRegistry,
          connectClisForServer: params.connectClisForServer,
          syncDiscoveryAfterMutation: params.syncDiscoveryAfterMutation,
        });
      });
    },
  };
}

function buildDeleteOrUnbindHandler(params: {
  readonly client: McpCatalogClient | undefined;
  readonly gatewayHealth: GatewayHealthTone;
  readonly scopeMode: McpCatalogScopeMode;
  readonly activeWorkspaceId: string | null | undefined;
  readonly editingId: string | null;
  readonly setRegistry: Dispatch<SetStateAction<ConsoleMcpRegistryResponse | null>>;
  readonly setEditingId: Dispatch<SetStateAction<string | null>>;
  readonly setForm: Dispatch<SetStateAction<McpCatalogFormState>>;
  readonly setErrorText: Dispatch<SetStateAction<string | null>>;
  readonly resetForm: () => void;
  readonly syncDiscoveryAfterMutation: () => Promise<void>;
  readonly runAction: (action: () => Promise<void>) => Promise<void>;
  readonly handleUpsert: McpCatalogActionHandlers['handleUpsert'];
}): (server: ConsoleMcpServerItem) => Promise<void> {
  return async (server: ConsoleMcpServerItem): Promise<void> => {
    if (params.gatewayHealth !== 'online') return;
    const trimmedWorkspaceId = params.activeWorkspaceId?.trim() ?? '';
    const unbindRequest =
      params.scopeMode === 'project' && trimmedWorkspaceId.length > 0
        ? buildProjectUnbindRequest(server, trimmedWorkspaceId)
        : null;
    if (unbindRequest !== null) {
      if (server.pinnedTools.length > 0) {
        params.setEditingId(server.serverId);
        params.setForm({
          ...serverToMcpForm(server),
          workspaceIds: [...(unbindRequest.workspaceIds ?? [])],
          reviewedPinsForTarget: false,
          pendingUnbind: true,
        });
        params.setErrorText(null);
        return;
      }
      await params.handleUpsert(unbindRequest, params.editingId === server.serverId);
      return;
    }
    const del = params.client?.deleteMcpRegistryServer;
    if (!del) return;
    await params.runAction(async () => {
      params.setRegistry(await del.call(params.client, server.serverId));
      if (params.editingId === server.serverId) params.resetForm();
      await params.syncDiscoveryAfterMutation();
    });
  };
}

function buildUpsertHandler(params: {
  readonly client: McpCatalogClient | undefined;
  readonly gatewayHealth: GatewayHealthTone;
  readonly registry: ConsoleMcpRegistryResponse | null;
  readonly setRegistry: Dispatch<SetStateAction<ConsoleMcpRegistryResponse | null>>;
  readonly setErrorText: Dispatch<SetStateAction<string | null>>;
  readonly connectClisForServer?:
    | ((serverId: string, clis: readonly McpCliEngineTarget[]) => Promise<void>)
    | undefined;
  readonly resetForm: () => void;
  readonly syncDiscoveryAfterMutation: () => Promise<void>;
  readonly runAction: (action: () => Promise<void>) => Promise<void>;
  readonly t: TFunction;
}): McpCatalogActionHandlers['handleUpsert'] {
  return async (request, resetAfter, reviewedPinsForTarget = false, connectClis): Promise<void> => {
    const upsert = params.client?.upsertMcpRegistryServer;
    if (!upsert || params.gatewayHealth !== 'online') return;
    const existing = params.registry?.servers.find((server) => server.serverId === request.serverId);
    const pinnedTargetChanged =
      existing !== undefined &&
      existing.pinnedTools.length > 0 &&
      changesMcpPinnedToolTarget(existing, request);
    if (pinnedTargetChanged) {
      if (!reviewedPinsForTarget || request.pinnedTools === undefined || request.pinnedTools === null) {
        params.setErrorText(params.t('mcpCatalog.pinnedToolsReviewRequired'));
        return;
      }
      if (request.pinnedTools.length === 0) {
        params.setErrorText(params.t('mcpCatalog.validationPinnedToolTargetNeedsPins'));
        return;
      }
    }
    await params.runAction(async () => {
      params.setRegistry(await upsert.call(params.client, request));
      if (connectClis !== undefined && connectClis.length > 0 && params.connectClisForServer !== undefined) {
        await params.connectClisForServer(request.serverId, connectClis);
      }
      if (resetAfter) params.resetForm();
      await params.syncDiscoveryAfterMutation();
    });
  };
}

export function createMcpCatalogActions({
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
  connectClisForServer,
  t,
}: McpCatalogActionParams): McpCatalogActionHandlers {
  const runAction = async (action: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setErrorText(null);
    try {
      await action();
    } catch (error: unknown) {
      setErrorText(describeError(error, fallbackError));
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

  const handleUpsert = buildUpsertHandler({
    client,
    gatewayHealth,
    registry,
    setRegistry,
    setErrorText,
    connectClisForServer,
    resetForm,
    syncDiscoveryAfterMutation,
    runAction,
    t,
  });

  const handleSave = async (): Promise<void> => {
    const validated = validateMcpFormDraft(effectiveForm, t);
    if (!validated.ok) {
      setErrorText(validated.error);
      return;
    }
    if (pinnedToolsReviewRequired && !form.reviewedPinsForTarget) {
      setErrorText(t('mcpCatalog.pinnedToolsReviewRequired'));
      return;
    }
    if (pinnedToolsReviewRequired && form.pinnedTools.length === 0) {
      setErrorText(t('mcpCatalog.validationPinnedToolTargetNeedsPins'));
      return;
    }
    const targetClis = editingId === null ? selectedFormClis : undefined;
    await handleUpsert(validated.request, true, form.reviewedPinsForTarget, targetClis);
  };

  const batchHandlers = buildBatchActionHandlers({
    client,
    gatewayHealth,
    registry,
    scopeMode,
    activeWorkspaceId,
    setRegistry,
    connectClisForServer,
    syncDiscoveryAfterMutation,
    runAction,
  });

  const handleDeleteOrUnbind = buildDeleteOrUnbindHandler({
    client,
    gatewayHealth,
    scopeMode,
    activeWorkspaceId,
    editingId,
    setRegistry,
    setEditingId,
    setForm,
    setErrorText,
    resetForm,
    syncDiscoveryAfterMutation,
    runAction,
    handleUpsert,
  });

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

  const handleSyncPins = buildSyncPinsHandler({
    client,
    gatewayHealth,
    editingId,
    runAction,
    setRegistry,
    setForm,
  });

  return {
    handleUpsert,
    handleSave,
    ...batchHandlers,
    handleDeleteOrUnbind,
    handlePreviewRoleMount,
    handleToggleEnabled: (server) =>
      handleUpsert(buildToggleEnabledRequest(server), false),
    handleSyncPins,
    resetForm,
  };
}
