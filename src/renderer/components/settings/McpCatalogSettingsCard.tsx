import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConsoleProjectItem } from '../../api/types';
import type { GatewayHealthTone } from '../rail/LeftIconRail';
import { McpDiscoveredImportSection } from './McpDiscoveredImportSection';
import { McpRegisteredServersCard } from './McpRegisteredServersCard';
import { McpRoleMountPreviewSection } from './McpRoleMountPreviewSection';
import { McpServerFormSection } from './McpServerFormSection';
import {
  type McpCatalogClient,
  type McpCatalogScopeMode,
} from './mcpCatalogDataOps';
import {
  enforceModeOnFormDraft,
  resolveCandidateFormTarget,
  serverToMcpForm,
} from './mcpCatalogValidation';
import { useMcpCatalogController } from './useMcpCatalogController';

export type { McpCatalogClient, McpCatalogScopeMode } from './mcpCatalogDataOps';

export interface McpCatalogSettingsCardProps {
  readonly active?: boolean | undefined;
  readonly scopeMode?: McpCatalogScopeMode | undefined;
  readonly client?: McpCatalogClient | undefined;
  readonly gatewayHealth: GatewayHealthTone;
  readonly projects?: readonly ConsoleProjectItem[] | undefined;
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeProjectName?: string | null | undefined;
  readonly activeHostPath?: string | null | undefined;
  readonly onOpenCounterpartScope?: (() => void) | undefined;
}

function buildPreflightHandlers(
  preflight: ReturnType<typeof useMcpCatalogController>['preflight'],
) {
  return {
    preflightById: preflight.preflightById,
    preflightLoading: preflight.preflightLoading,
    onRunPreflightAll: preflight.preflightAvailable
      ? () => { void preflight.runPreflightAll(); }
      : undefined,
    cliSyncById: preflight.cliSyncById,
    syncingCliKey: preflight.syncingCliKey,
    onToggleCli: preflight.cliSyncAvailable
      ? (serverId: string, cli: 'codex' | 'claude' | 'gemini', nextConnected: boolean) => {
          void preflight.toggleServerCliTarget(serverId, cli, nextConnected);
        }
      : undefined,
    onConnectAllClis: preflight.cliSyncAvailable
      ? (serverId: string) => { void preflight.syncAllClisForServer(serverId); }
      : undefined,
  };
}

export function McpCatalogSettingsCard({
  active = true,
  scopeMode = 'global',
  client,
  gatewayHealth,
  projects = [],
  activeWorkspaceId,
  activeProjectName,
  activeHostPath,
  onOpenCounterpartScope,
}: McpCatalogSettingsCardProps): ReactElement | null {
  const { t } = useTranslation();
  const ctrl = useMcpCatalogController({
    active,
    scopeMode,
    client,
    gatewayHealth,
    activeWorkspaceId,
    t,
  });

  if (!active) return null;

  const allServers = ctrl.registry?.servers ?? [];
  const onProbeServer = client?.probeMcpRegistryServer?.bind(client);
  const hasDiscoverySection =
    client?.discoverMcpCandidates !== undefined || ctrl.discovered.length > 0;
  const isOnline = gatewayHealth === 'online';
  const canSave = isOnline && client?.upsertMcpRegistryServer !== undefined;
  const preflightHandlers = buildPreflightHandlers(ctrl.preflight);
  const cliFormProps = ctrl.preflight.cliSyncAvailable
    ? { selectedFormClis: ctrl.selectedFormClis, onChangeFormClis: ctrl.setSelectedFormClis }
    : {};
  const onSyncPins =
    client?.syncMcpRegistryServerPins !== undefined
      ? (serverId: string) => { void ctrl.handleSyncPins(serverId); }
      : undefined;

  return (
    <div
      data-testid="mcp-catalog-settings-card"
      data-scope-mode={scopeMode}
      className="space-y-5 text-xs"
    >
      <McpRegisteredServersCard
        scopeMode={scopeMode}
        registry={ctrl.registry}
        projects={projects}
        activeWorkspaceId={activeWorkspaceId}
        activeProjectName={activeProjectName}
        activeHostPath={activeHostPath}
        hasDiscoverySection={hasDiscoverySection}
        gatewayHealth={gatewayHealth}
        loading={ctrl.loading}
        busy={ctrl.busy}
        errorText={ctrl.errorText}
        onOpenCounterpartScope={onOpenCounterpartScope}
        onRefresh={() => {
          void ctrl.loadCatalogAndDiscovery();
        }}
        {...preflightHandlers}
        onProbeServer={onProbeServer}
        onToggleEnabled={(server) => {
          void ctrl.handleToggleEnabled(server);
        }}
        onEdit={(server) => {
          ctrl.setEditingId(server.serverId);
          ctrl.setForm(enforceModeOnFormDraft(serverToMcpForm(server), scopeMode, activeWorkspaceId));
          ctrl.setErrorText(null);
        }}
        onDelete={(server) => {
          void ctrl.handleDeleteOrUnbind(server);
        }}
      />

      {hasDiscoverySection ? (
        <McpDiscoveredImportSection
          scopeMode={scopeMode}
          candidates={ctrl.discovered}
          registeredServers={allServers}
          projects={projects}
          activeWorkspaceId={activeWorkspaceId}
          activeProjectName={activeProjectName}
          loading={ctrl.loading}
          errorText={ctrl.discoverError}
          busy={ctrl.busy}
          online={isOnline}
          canImport={canSave}
          cliSyncAvailable={ctrl.preflight.cliSyncAvailable}
          onImport={(req, targetClis) => {
            void ctrl.handleUpsert(req, false, false, targetClis);
          }}
          onBulkImport={(candidates, accessByKey, targetClis) => {
            void ctrl.handleBulkImportCandidates(candidates, accessByKey, targetClis);
          }}
          onLoadIntoEditor={(candidate, registered) => {
            const target = resolveCandidateFormTarget(
              candidate,
              registered,
              scopeMode,
              activeWorkspaceId,
            );
            ctrl.setEditingId(target.editingId);
            ctrl.setForm(target.form);
            ctrl.setErrorText(null);
          }}
        />
      ) : null}

      <McpServerFormSection
        scopeMode={scopeMode}
        form={ctrl.form}
        setForm={ctrl.setForm}
        editingId={ctrl.editingId}
        projects={projects}
        activeWorkspaceId={activeWorkspaceId}
        activeProjectName={activeProjectName}
        activeHostPath={activeHostPath}
        busy={ctrl.busy}
        canSave={canSave}
        pinnedToolsReviewRequired={ctrl.pinnedToolsReviewRequired}
        {...cliFormProps}
        onQuickConnect={canSave ? ctrl.handleQuickConnect : undefined}
        onSyncPins={onSyncPins}
        onCancelEdit={ctrl.resetForm}
        onSave={() => {
          void ctrl.handleSave();
        }}
      />

      {client?.resolveMcpRoleMount !== undefined ? (
        <McpRoleMountPreviewSection
          scopeMode={scopeMode}
          previewRole={ctrl.previewRole}
          projects={projects}
          activeWorkspaceId={activeWorkspaceId}
          activeProjectName={activeProjectName}
          mountPreview={ctrl.mountPreview}
          busy={ctrl.busy}
          online={isOnline}
          onSelectRole={ctrl.setPreviewRole}
          onRunPreview={() => {
            void ctrl.handlePreviewRoleMount();
          }}
        />
      ) : null}
    </div>
  );
}
