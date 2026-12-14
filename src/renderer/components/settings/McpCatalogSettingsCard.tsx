import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConsoleProjectItem } from '../../api/types';
import type { GatewayHealthTone } from '../rail/LeftIconRail';
import { McpDiscoveredImportSection } from './McpDiscoveredImportSection';
import { McpRegisteredServersCard } from './McpRegisteredServersCard';
import { McpRoleMountPreviewSection } from './McpRoleMountPreviewSection';
import { McpServerFormSection } from './McpServerFormSection';
import {
  resolveCandidateFormTarget,
  serverToMcpForm,
  type McpCatalogClient,
  type McpCatalogDefaultScopeFilter,
} from './mcpCatalogValidation';
import { useMcpCatalogController } from './useMcpCatalogController';

export type {
  McpCatalogClient,
  McpCatalogDefaultScopeFilter,
  McpCatalogScopeFilter,
} from './mcpCatalogValidation';

export interface McpCatalogSettingsCardProps {
  readonly active?: boolean | undefined;
  readonly client?: McpCatalogClient | undefined;
  readonly gatewayHealth: GatewayHealthTone;
  readonly projects?: readonly ConsoleProjectItem[] | undefined;
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeProjectName?: string | null | undefined;
  readonly defaultScopeFilter?: McpCatalogDefaultScopeFilter | undefined;
}

export function McpCatalogSettingsCard({
  active = true,
  client,
  gatewayHealth,
  projects = [],
  activeWorkspaceId,
  activeProjectName,
  defaultScopeFilter,
}: McpCatalogSettingsCardProps): ReactElement | null {
  const { t } = useTranslation();
  const ctrl = useMcpCatalogController({
    active,
    client,
    gatewayHealth,
    activeWorkspaceId,
    defaultScopeFilter,
    t,
  });

  if (!active) return null;

  const allServers = ctrl.registry?.servers ?? [];
  const hasDiscoverySection =
    client?.discoverMcpCandidates !== undefined || ctrl.discovered.length > 0;
  const isOnline = gatewayHealth === 'online';
  const canSave = isOnline && client?.upsertMcpRegistryServer !== undefined;

  return (
    <div data-testid="mcp-catalog-settings-card" className="space-y-5 text-xs">
      <McpRegisteredServersCard
        registry={ctrl.registry}
        projects={projects}
        activeWorkspaceId={activeWorkspaceId}
        activeProjectName={activeProjectName}
        scopeFilter={ctrl.scopeFilter}
        hasDiscoverySection={hasDiscoverySection}
        gatewayHealth={gatewayHealth}
        loading={ctrl.loading}
        busy={ctrl.busy}
        errorText={ctrl.errorText}
        onSelectScopeFilter={ctrl.setScopeFilter}
        onRefresh={() => {
          void ctrl.loadCatalogAndDiscovery();
        }}
        onToggleEnabled={(server) => {
          void ctrl.handleToggleEnabled(server);
        }}
        onEdit={(server) => {
          ctrl.setEditingId(server.serverId);
          ctrl.setForm(serverToMcpForm(server));
          ctrl.setErrorText(null);
        }}
        onDelete={(id) => {
          void ctrl.handleDelete(id);
        }}
      />

      {hasDiscoverySection ? (
        <McpDiscoveredImportSection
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
          onImport={(req) => {
            void ctrl.handleUpsert(req, false);
          }}
          onLoadIntoEditor={(candidate, registered) => {
            const target = resolveCandidateFormTarget(candidate, registered);
            ctrl.setEditingId(target.editingId);
            ctrl.setForm(target.form);
            ctrl.setErrorText(null);
          }}
        />
      ) : null}

      <McpServerFormSection
        form={ctrl.form}
        setForm={ctrl.setForm}
        editingId={ctrl.editingId}
        projects={projects}
        activeWorkspaceId={activeWorkspaceId}
        activeProjectName={activeProjectName}
        busy={ctrl.busy}
        canSave={canSave}
        onCancelEdit={ctrl.resetForm}
        onSave={() => {
          void ctrl.handleSave();
        }}
      />

      {client?.resolveMcpRoleMount !== undefined ? (
        <McpRoleMountPreviewSection
          previewRole={ctrl.previewRole}
          previewWorkspaceId={ctrl.previewWorkspaceId}
          projects={projects}
          activeWorkspaceId={activeWorkspaceId}
          activeProjectName={activeProjectName}
          mountPreview={ctrl.mountPreview}
          busy={ctrl.busy}
          online={isOnline}
          onSelectRole={ctrl.setPreviewRole}
          onSelectWorkspaceId={ctrl.setPreviewWorkspaceId}
          onRunPreview={() => {
            void ctrl.handlePreviewRoleMount();
          }}
        />
      ) : null}
    </div>
  );
}
