import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  ConsoleMcpRegistryResponse,
  ConsoleMcpServerItem,
  ConsoleProjectItem,
} from '../../api/types';
import { TW_BTN_SECONDARY, TW_CARD, TW_FOCUS_RING } from '../../styles/twTokens';
import { RefreshIcon, ShieldIcon } from '../icons/MonolineIcons';
import type { GatewayHealthTone } from '../rail/LeftIconRail';
import { McpServerRow } from './McpServerRow';
import {
  filterMcpServersByScope,
  resolveActiveScopeLabel,
  type McpCatalogScopeFilter,
} from './mcpCatalogValidation';

export interface McpRegisteredServersCardProps {
  readonly registry: ConsoleMcpRegistryResponse | null;
  readonly projects: readonly ConsoleProjectItem[];
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeProjectName?: string | null | undefined;
  readonly scopeFilter: McpCatalogScopeFilter;
  readonly hasDiscoverySection: boolean;
  readonly gatewayHealth: GatewayHealthTone;
  readonly loading: boolean;
  readonly busy: boolean;
  readonly errorText: string | null;
  readonly onSelectScopeFilter: (filter: McpCatalogScopeFilter) => void;
  readonly onRefresh: () => void;
  readonly onToggleEnabled: (server: ConsoleMcpServerItem) => void;
  readonly onEdit: (server: ConsoleMcpServerItem) => void;
  readonly onDelete: (serverId: string) => void;
}

function ScopeFilterTabBar({
  scopeFilter,
  hasActiveWorkspace,
  activeScopeLabel,
  onSelect,
}: {
  readonly scopeFilter: McpCatalogScopeFilter;
  readonly hasActiveWorkspace: boolean;
  readonly activeScopeLabel: string;
  readonly onSelect: (filter: McpCatalogScopeFilter) => void;
}): ReactElement {
  const { t } = useTranslation();
  const pills: readonly { readonly id: McpCatalogScopeFilter; readonly label: string }[] = [
    { id: 'all', label: t('mcpCatalog.scopeFilterAll') },
    { id: 'global', label: t('mcpCatalog.scopeFilterGlobal') },
    ...(hasActiveWorkspace
      ? [
          {
            id: 'active_workspace' as const,
            label: t('mcpCatalog.scopeFilterActiveWorkspace', { name: activeScopeLabel }),
          },
        ]
      : []),
    { id: 'workspace_only', label: t('mcpCatalog.scopeFilterWorkspaceOnly') },
  ];

  return (
    <div
      role="tablist"
      aria-label={t('mcpCatalog.scopeLabel')}
      className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-1"
    >
      {pills.map((pill) => {
        const isSelected = scopeFilter === pill.id;
        return (
          <button
            key={pill.id}
            type="button"
            role="tab"
            aria-selected={isSelected}
            data-testid={`mcp-scope-filter-${pill.id}`}
            onClick={() => {
              onSelect(pill.id);
            }}
            className={`rounded-lg px-3 py-1 text-xs transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING} ${
              isSelected
                ? 'bg-[var(--card)] font-semibold text-[var(--foreground)] shadow-xs'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            {pill.label}
          </button>
        );
      })}
    </div>
  );
}

export function McpRegisteredServersCard({
  registry,
  projects,
  activeWorkspaceId,
  activeProjectName,
  scopeFilter,
  hasDiscoverySection,
  gatewayHealth,
  loading,
  busy,
  errorText,
  onSelectScopeFilter,
  onRefresh,
  onToggleEnabled,
  onEdit,
  onDelete,
}: McpRegisteredServersCardProps): ReactElement {
  const { t } = useTranslation();
  const allServers = registry?.servers ?? [];
  const filteredServers = filterMcpServersByScope(allServers, scopeFilter, activeWorkspaceId);
  const hasActiveWorkspace = (activeWorkspaceId?.trim().length ?? 0) > 0;
  const showScopeFilters =
    projects.length > 0 ||
    hasActiveWorkspace ||
    allServers.some((server) => server.scope === 'workspace');
  const activeScopeLabel = resolveActiveScopeLabel(
    projects,
    activeWorkspaceId,
    activeProjectName,
    t('mcpCatalog.scopeFilterWorkspaceOnly'),
  );

  return (
    <section className={`${TW_CARD} space-y-4 p-5`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[var(--foreground)]">
              {t('mcpCatalog.title')}
            </h3>
            {registry !== null ? (
              <span className="rounded-full bg-[var(--secondary)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                {t('mcpCatalog.profileHash', { hash: registry.catalogProfileHash.slice(0, 12) })}
              </span>
            ) : null}
          </div>
          <p className="text-[11px] text-[var(--muted-foreground)]">{t('mcpCatalog.subtitle')}</p>
          <p className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--sidebar)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--foreground)]">
            <ShieldIcon className="size-3.5 shrink-0 text-[var(--link)]" />
            <span>{t('mcpCatalog.policyNote')}</span>
          </p>
        </div>
        <button
          type="button"
          data-testid="mcp-catalog-refresh-btn"
          disabled={gatewayHealth !== 'online' || busy || loading}
          onClick={onRefresh}
          className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} shrink-0 cursor-pointer`}
        >
          <RefreshIcon className="size-3.5" />
          <span>{t('mcpCatalog.refresh')}</span>
        </button>
      </header>

      {showScopeFilters ? (
        <ScopeFilterTabBar
          scopeFilter={scopeFilter}
          hasActiveWorkspace={hasActiveWorkspace}
          activeScopeLabel={activeScopeLabel}
          onSelect={onSelectScopeFilter}
        />
      ) : null}

      {gatewayHealth !== 'online' ? (
        <p className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3 py-2 text-[11px] text-[var(--muted-foreground)]">
          {t('mcpCatalog.offlineNote')}
        </p>
      ) : null}

      {errorText !== null ? (
        <p data-testid="mcp-catalog-error" role="alert" className="text-xs text-[var(--error)]">
          {errorText}
        </p>
      ) : null}

      {loading && registry === null ? (
        <p className="py-2 text-xs text-[var(--muted-foreground)]">
          {t('mcpCatalog.loadingCatalog')}
        </p>
      ) : filteredServers.length === 0 ? (
        <p
          data-testid="mcp-catalog-empty"
          className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3 py-2.5 text-xs text-[var(--muted-foreground)]"
        >
          {hasDiscoverySection ? t('mcpCatalog.emptyGuided') : t('mcpCatalog.empty')}
        </p>
      ) : (
        <div className="space-y-2">
          {filteredServers.map((server) => (
            <McpServerRow
              key={server.serverId}
              server={server}
              projects={projects}
              activeWorkspaceId={activeWorkspaceId}
              activeProjectName={activeProjectName}
              busy={busy}
              onToggleEnabled={onToggleEnabled}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </div>
      )}
    </section>
  );
}
