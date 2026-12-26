import type { ReactElement } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type {
  ConsoleMcpRegistryProbeResponse,
  ConsoleMcpRegistryResponse,
  ConsoleMcpServerItem,
  ConsoleProjectItem,
  McpCliEngineTarget,
  McpServerCliSyncStatusItem,
  McpServerPreflightItem,
} from '../../api/types';
import { TW_BTN_SECONDARY, TW_CARD, TW_FOCUS_RING } from '../../styles/twTokens';
import { FolderClosedIcon, RefreshIcon, ShieldIcon } from '../icons/MonolineIcons';
import type { GatewayHealthTone } from '../rail/LeftIconRail';
import { McpServerRow } from './McpServerRow';
import {
  resolveActiveScopeLabel,
  serverMatchesWorkspace,
  type McpCatalogScopeMode,
} from './mcpCatalogDataOps';

export interface McpRegisteredServersCardProps {
  readonly scopeMode: McpCatalogScopeMode;
  readonly registry: ConsoleMcpRegistryResponse | null;
  readonly projects: readonly ConsoleProjectItem[];
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeProjectName?: string | null | undefined;
  readonly activeHostPath?: string | null | undefined;
  readonly hasDiscoverySection: boolean;
  readonly gatewayHealth: GatewayHealthTone;
  readonly loading: boolean;
  readonly busy: boolean;
  readonly errorText: string | null;
  readonly onOpenCounterpartScope?: (() => void) | undefined;
  readonly onRefresh: () => void;
  readonly preflightById?: ReadonlyMap<string, McpServerPreflightItem> | undefined;
  readonly preflightLoading?: boolean | undefined;
  readonly onRunPreflightAll?: (() => void) | undefined;
  readonly cliSyncById?: ReadonlyMap<string, McpServerCliSyncStatusItem> | undefined;
  readonly syncingCliKey?: string | null | undefined;
  readonly onToggleCli?: ((serverId: string, cli: McpCliEngineTarget, nextConnected: boolean) => void) | undefined;
  readonly onConnectAllClis?: ((serverId: string) => void) | undefined;
  readonly onProbeServer?:
    | ((
        serverId: string,
        workspaceId: string | null,
        signal: AbortSignal,
      ) => Promise<ConsoleMcpRegistryProbeResponse>)
    | undefined;
  readonly onToggleEnabled: (server: ConsoleMcpServerItem) => void;
  readonly onEdit: (server: ConsoleMcpServerItem) => void;
  readonly onDelete: (server: ConsoleMcpServerItem) => void;
}

function resolveRegisteredCardCopy(
  scopeMode: McpCatalogScopeMode,
  activeName: string,
  hasDiscoverySection: boolean,
  t: TFunction,
): { readonly heading: string; readonly subtitle: string; readonly emptyCopy: string } {
  if (scopeMode === 'global') {
    return {
      heading: t('mcpCatalog.globalTitle'),
      subtitle: t('mcpCatalog.globalSubtitle'),
      emptyCopy: hasDiscoverySection ? t('mcpCatalog.emptyGlobalGuided') : t('mcpCatalog.emptyGlobal'),
    };
  }
  return {
    heading: t('mcpCatalog.projectTitle', { name: activeName }),
    subtitle: t('mcpCatalog.projectSubtitle', { name: activeName }),
    emptyCopy: hasDiscoverySection
      ? t('mcpCatalog.emptyProjectGuided', { name: activeName })
      : t('mcpCatalog.emptyProject', { name: activeName }),
  };
}

function GlobalCounterpartCallout({
  workspaceScopedCount,
  activeProjectName,
  onOpenCounterpartScope,
}: {
  readonly workspaceScopedCount: number;
  readonly activeProjectName?: string | null | undefined;
  readonly onOpenCounterpartScope?: (() => void) | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  const trimmedName = activeProjectName?.trim() ?? '';
  if (workspaceScopedCount === 0 && (trimmedName.length === 0 || onOpenCounterpartScope === undefined)) {
    return null;
  }
  return (
    <div
      data-testid="mcp-global-counterpart-callout"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3.5 py-2.5 text-xs"
    >
      <div className="flex min-w-0 items-center gap-2 text-[var(--muted-foreground)]">
        <FolderClosedIcon className="size-3.5 shrink-0 text-[var(--link)]" />
        <span>
          {workspaceScopedCount > 0
            ? t('mcpCatalog.globalCounterpartSummary', { count: workspaceScopedCount })
            : t('mcpCatalog.globalCounterpartEmpty')}
        </span>
      </div>
      {trimmedName.length > 0 && onOpenCounterpartScope !== undefined ? (
        <button
          type="button"
          data-testid="mcp-jump-to-project-scope-btn"
          onClick={onOpenCounterpartScope}
          className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} shrink-0 cursor-pointer`}
        >
          {t('mcpCatalog.jumpToProjectScope', { name: trimmedName })}
        </button>
      ) : null}
    </div>
  );
}

function InheritedGlobalStrip({
  globalServers,
  onOpenCounterpartScope,
}: {
  readonly globalServers: readonly ConsoleMcpServerItem[];
  readonly onOpenCounterpartScope?: (() => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-testid="mcp-inherited-global-strip"
      className="space-y-2 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3.5 py-3 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-[var(--foreground)]">
          {t('mcpCatalog.inheritedGlobalTitle', { count: globalServers.length })}
        </span>
        {onOpenCounterpartScope !== undefined ? (
          <button
            type="button"
            data-testid="mcp-jump-to-global-scope-btn"
            onClick={onOpenCounterpartScope}
            className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} shrink-0 cursor-pointer`}
          >
            {t('mcpCatalog.jumpToGlobalScope')}
          </button>
        ) : null}
      </div>
      {globalServers.length === 0 ? (
        <p className="text-[11px] text-[var(--muted-foreground)]">
          {t('mcpCatalog.inheritedGlobalEmpty')}
        </p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {globalServers.map((server) => (
            <span
              key={server.serverId}
              data-testid={`mcp-inherited-global-pill-${server.serverId}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1 text-[11px] text-[var(--foreground)]"
            >
              <span className="font-mono font-medium">{server.displayName}</span>
              <span className="font-mono text-[var(--muted-foreground)]">{server.accessClass}</span>
              {!server.enabled ? (
                <span className="text-[var(--muted-foreground)]">
                  ({t('mcpCatalog.disabledBadge')})
                </span>
              ) : null}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

const RUNNER_SYNC_STATUS_LABELS = {
  not_checked: 'mcpCatalog.runnerSyncNotChecked',
  applied: 'mcpCatalog.runnerSyncApplied',
  pending: 'mcpCatalog.runnerSyncPending',
} as const satisfies Record<ConsoleMcpRegistryResponse['runnerSyncStatus'], string>;

const RUNNER_SYNC_STATUS_CLASSES: Readonly<
  Record<ConsoleMcpRegistryResponse['runnerSyncStatus'], string>
> = {
  not_checked: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
  applied: 'bg-[var(--success-soft)] text-[var(--success)]',
  pending: 'bg-[var(--warning-soft)] text-[var(--warning)]',
};

function RunnerSyncStatus({
  registry,
  t,
}: {
  readonly registry: ConsoleMcpRegistryResponse;
  readonly t: TFunction;
}): ReactElement {
  return (
    <div
      data-testid="mcp-runner-sync-status"
      data-state={registry.runnerSyncStatus}
      role="status"
      aria-live="polite"
      className="space-y-1 rounded-lg bg-[var(--sidebar)] px-2.5 py-2 text-[11px]"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-[var(--foreground)]">{t('mcpCatalog.runnerSyncLabel')}</span>
        <span
          className={`rounded-full px-2 py-0.5 font-semibold ${
            RUNNER_SYNC_STATUS_CLASSES[registry.runnerSyncStatus]
          }`}
        >
          {t(RUNNER_SYNC_STATUS_LABELS[registry.runnerSyncStatus])}
        </span>
        {registry.runnerSyncSnapshotHash !== null ? (
          <span
            data-testid="mcp-runner-sync-snapshot-hash"
            title={registry.runnerSyncSnapshotHash}
            className="font-mono text-[var(--muted-foreground)]"
          >
            {t('mcpCatalog.runnerSyncSnapshotHash', {
              hash: registry.runnerSyncSnapshotHash.slice(0, 12),
            })}
          </span>
        ) : null}
      </div>
      <p className="text-[var(--muted-foreground)]">{t('mcpCatalog.runnerSyncNote')}</p>
    </div>
  );
}

function RegisteredServersBody({
  scopeMode,
  loading,
  hasRegistry,
  visibleServers,
  emptyCopy,
  projects,
  activeWorkspaceId,
  activeProjectName,
  busy,
  online,
  preflightById,
  preflightLoading,
  cliSyncById,
  syncingCliKey,
  onToggleCli,
  onConnectAllClis,
  onProbeServer,
  onToggleEnabled,
  onEdit,
  onDelete,
}: {
  readonly scopeMode: McpCatalogScopeMode;
  readonly loading: boolean;
  readonly hasRegistry: boolean;
  readonly visibleServers: readonly ConsoleMcpServerItem[];
  readonly emptyCopy: string;
  readonly projects: readonly ConsoleProjectItem[];
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeProjectName?: string | null | undefined;
  readonly busy: boolean;
  readonly online: boolean;
  readonly preflightById?: ReadonlyMap<string, McpServerPreflightItem> | undefined;
  readonly preflightLoading?: boolean | undefined;
  readonly cliSyncById?: ReadonlyMap<string, McpServerCliSyncStatusItem> | undefined;
  readonly syncingCliKey?: string | null | undefined;
  readonly onToggleCli?: ((serverId: string, cli: McpCliEngineTarget, nextConnected: boolean) => void) | undefined;
  readonly onConnectAllClis?: ((serverId: string) => void) | undefined;
  readonly onProbeServer?:
    | ((
        serverId: string,
        workspaceId: string | null,
        signal: AbortSignal,
      ) => Promise<ConsoleMcpRegistryProbeResponse>)
    | undefined;
  readonly onToggleEnabled: (server: ConsoleMcpServerItem) => void;
  readonly onEdit: (server: ConsoleMcpServerItem) => void;
  readonly onDelete: (server: ConsoleMcpServerItem) => void;
}): ReactElement {
  const { t } = useTranslation();
  if (loading && !hasRegistry) {
    return (
      <p className="py-2 text-xs text-[var(--muted-foreground)]">
        {t('mcpCatalog.loadingCatalog')}
      </p>
    );
  }
  if (visibleServers.length === 0) {
    return (
      <p
        data-testid="mcp-catalog-empty"
        className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3 py-2.5 text-xs text-[var(--muted-foreground)]"
      >
        {emptyCopy}
      </p>
    );
  }
  return (
    <div className="space-y-2">
      {visibleServers.map((server) => (
        <McpServerRow
          key={`${server.serverId}:${scopeMode}:${activeWorkspaceId?.trim() ?? ''}:${server.updatedAtMs}:${server.enabled ? 'enabled' : 'disabled'}`}
          scopeMode={scopeMode}
          server={server}
          projects={projects}
          activeWorkspaceId={activeWorkspaceId}
          activeProjectName={activeProjectName}
          busy={busy}
          online={online}
          preflight={preflightById?.get(server.serverId)}
          preflightLoading={preflightLoading}
          cliSyncStatus={cliSyncById?.get(server.serverId)}
          syncingCliKey={syncingCliKey}
          onToggleCli={onToggleCli}
          onConnectAllClis={onConnectAllClis}
          onProbeServer={onProbeServer}
          onToggleEnabled={onToggleEnabled}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ))}
    </div>
  );
}

function RegisteredHeaderActions({
  online,
  busy,
  loading,
  preflightLoading,
  onRunPreflightAll,
  onRefresh,
}: {
  readonly online: boolean;
  readonly busy: boolean;
  readonly loading: boolean;
  readonly preflightLoading: boolean;
  readonly onRunPreflightAll?: (() => void) | undefined;
  readonly onRefresh: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
      {onRunPreflightAll !== undefined ? (
        <button
          type="button"
          data-testid="mcp-catalog-preflight-all-btn"
          disabled={!online || busy || preflightLoading}
          onClick={onRunPreflightAll}
          className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
        >
          <RefreshIcon className="size-3.5" />
          <span>{t(preflightLoading ? 'mcpCatalog.preflightChecking' : 'mcpCatalog.preflightAllBtn')}</span>
        </button>
      ) : null}
      <button
        type="button"
        data-testid="mcp-catalog-refresh-btn"
        disabled={!online || busy || loading}
        onClick={onRefresh}
        className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
      >
        <RefreshIcon className="size-3.5" />
        <span>{t('mcpCatalog.refresh')}</span>
      </button>
    </div>
  );
}

export function McpRegisteredServersCard({
  scopeMode,
  registry,
  projects,
  activeWorkspaceId,
  activeProjectName,
  activeHostPath,
  hasDiscoverySection,
  gatewayHealth,
  loading,
  busy,
  errorText,
  onOpenCounterpartScope,
  onRefresh,
  preflightById,
  preflightLoading = false,
  onRunPreflightAll,
  cliSyncById,
  syncingCliKey,
  onToggleCli,
  onConnectAllClis,
  onProbeServer,
  onToggleEnabled,
  onEdit,
  onDelete,
}: McpRegisteredServersCardProps): ReactElement {
  const { t } = useTranslation();
  const allServers = registry?.servers ?? [];
  const globalServers = allServers.filter((s) => s.scope === 'global');
  const workspaceScopedCount = allServers.filter((s) => s.scope === 'workspace').length;
  const visibleServers =
    scopeMode === 'global'
      ? globalServers
      : allServers.filter((s) => serverMatchesWorkspace(s, activeWorkspaceId));

  const activeName = resolveActiveScopeLabel(
    projects,
    activeWorkspaceId,
    activeProjectName,
    t('mcpCatalog.currentFolderFallback'),
  );
  const { heading, subtitle, emptyCopy } = resolveRegisteredCardCopy(
    scopeMode,
    activeName,
    hasDiscoverySection,
    t,
  );
  const hostPathLine = scopeMode === 'project' ? (activeHostPath?.trim() ?? '') : '';
  return (
    <section className={`${TW_CARD} space-y-4 p-5`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[var(--foreground)]">{heading}</h3>
            {registry !== null ? (
              <span className="rounded-full bg-[var(--secondary)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                {t('mcpCatalog.profileHash', { hash: registry.catalogProfileHash.slice(0, 12) })}
              </span>
            ) : null}
          </div>
          {registry !== null ? (
            <RunnerSyncStatus registry={registry} t={t} />
          ) : null}
          {hostPathLine.length > 0 ? (
            <p className="truncate font-mono text-[11px] text-[var(--muted-foreground)]">
              {hostPathLine}
            </p>
          ) : null}
          <p className="text-[11px] text-[var(--muted-foreground)]">{subtitle}</p>
          <p className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--sidebar)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--foreground)]">
            <ShieldIcon className="size-3.5 shrink-0 text-[var(--link)]" />
            <span>{t('mcpCatalog.policyNote')}</span>
          </p>
        </div>
        <RegisteredHeaderActions
          online={gatewayHealth === 'online'}
          busy={busy}
          loading={loading}
          preflightLoading={preflightLoading}
          onRunPreflightAll={onRunPreflightAll}
          onRefresh={onRefresh}
        />
      </header>

      {gatewayHealth !== 'online' ? (
        <p className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3 py-2 text-[11px] text-[var(--muted-foreground)]">
          {t('mcpCatalog.offlineNote')}
        </p>
      ) : null}
      {onProbeServer !== undefined ? (
        <p data-testid="mcp-probe-note" className="text-[11px] text-[var(--muted-foreground)]">
          {t('mcpCatalog.probeNote')}
        </p>
      ) : null}

      {errorText !== null ? (
        <p data-testid="mcp-catalog-error" role="alert" className="text-xs text-[var(--error)]">
          {errorText}
        </p>
      ) : null}

      <RegisteredServersBody
        scopeMode={scopeMode}
        loading={loading}
        hasRegistry={registry !== null}
        visibleServers={visibleServers}
        emptyCopy={emptyCopy}
        projects={projects}
        activeWorkspaceId={activeWorkspaceId}
        activeProjectName={activeProjectName}
        busy={busy}
        online={gatewayHealth === 'online'}
        preflightById={preflightById}
        preflightLoading={preflightLoading}
        cliSyncById={cliSyncById}
        syncingCliKey={syncingCliKey}
        onToggleCli={onToggleCli}
        onConnectAllClis={onConnectAllClis}
        onProbeServer={onProbeServer}
        onToggleEnabled={onToggleEnabled}
        onEdit={onEdit}
        onDelete={onDelete}
      />

      {scopeMode === 'global' ? (
        <GlobalCounterpartCallout
          workspaceScopedCount={workspaceScopedCount}
          activeProjectName={activeProjectName}
          onOpenCounterpartScope={onOpenCounterpartScope}
        />
      ) : (
        <InheritedGlobalStrip
          globalServers={globalServers}
          onOpenCounterpartScope={onOpenCounterpartScope}
        />
      )}
    </section>
  );
}
