import type { Dispatch, SetStateAction } from 'react';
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
  changesMcpPinnedToolTarget,
  fetchDiscoveryCandidatesSafely,
  type McpCatalogClient,
  type McpCatalogScopeMode,
} from './mcpCatalogDataOps';
import {
  buildModeDefaultMcpForm,
  serverToMcpForm,
  validateMcpFormDraft,
  type McpCatalogFormState,
} from './mcpCatalogValidation';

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
  readonly t: TFunction;
}

export interface McpCatalogActionHandlers {
  readonly handleUpsert: (
    request: UpsertMcpRegistryServerRequest,
    resetAfter: boolean,
    reviewedPinsForTarget?: boolean,
  ) => Promise<void>;
  readonly handleSave: () => Promise<void>;
  readonly handleDeleteOrUnbind: (server: ConsoleMcpServerItem) => Promise<void>;
  readonly handlePreviewRoleMount: () => Promise<void>;
  readonly handleToggleEnabled: (server: ConsoleMcpServerItem) => Promise<void>;
  readonly resetForm: () => void;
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
  t,
}: McpCatalogActionParams): McpCatalogActionHandlers {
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

  const handleUpsert: McpCatalogActionHandlers['handleUpsert'] = async (
    request,
    resetAfter,
    reviewedPinsForTarget = false,
  ): Promise<void> => {
    const upsert = client?.upsertMcpRegistryServer;
    if (!upsert || gatewayHealth !== 'online') return;
    const existing = registry?.servers.find((server) => server.serverId === request.serverId);
    const pinnedTargetChanged =
      existing !== undefined &&
      existing.pinnedTools.length > 0 &&
      changesMcpPinnedToolTarget(existing, request);
    if (pinnedTargetChanged) {
      if (!reviewedPinsForTarget || request.pinnedTools === undefined || request.pinnedTools === null) {
        setErrorText(t('mcpCatalog.pinnedToolsReviewRequired'));
        return;
      }
      if (request.pinnedTools.length === 0) {
        setErrorText(t('mcpCatalog.validationPinnedToolTargetNeedsPins'));
        return;
      }
    }
    await runAction(async () => {
      setRegistry(await upsert.call(client, request));
      if (resetAfter) resetForm();
      await syncDiscoveryAfterMutation();
    });
  };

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
    await handleUpsert(validated.request, true, form.reviewedPinsForTarget);
  };

  const handleDeleteOrUnbind = async (server: ConsoleMcpServerItem): Promise<void> => {
    if (gatewayHealth !== 'online') return;
    const trimmedWorkspaceId = activeWorkspaceId?.trim() ?? '';
    const unbindRequest =
      scopeMode === 'project' && trimmedWorkspaceId.length > 0
        ? buildProjectUnbindRequest(server, trimmedWorkspaceId)
        : null;
    if (unbindRequest !== null) {
      if (server.pinnedTools.length > 0) {
        setEditingId(server.serverId);
        setForm({
          ...serverToMcpForm(server),
          workspaceIds: [...(unbindRequest.workspaceIds ?? [])],
          reviewedPinsForTarget: false,
          pendingUnbind: true,
        });
        setErrorText(null);
        return;
      }
      await handleUpsert(unbindRequest, editingId === server.serverId);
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

  return {
    handleUpsert,
    handleSave,
    handleDeleteOrUnbind,
    handlePreviewRoleMount,
    handleToggleEnabled: (server) =>
      handleUpsert(buildToggleEnabledRequest(server), false),
    resetForm,
  };
}
