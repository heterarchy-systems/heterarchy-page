import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ALL_MCP_CLI_TARGETS,
  type ConsoleMcpServerItem,
  type DiscoveredMcpCandidateItem,
  type McpCliEngineTarget,
  type McpDiscoverySource,
  type McpServerCliSyncStatusItem,
  type McpServerPreflightItem,
} from '../../../api/types';
import { TW_BTN_SECONDARY, TW_FOCUS_RING } from '../../../styles/twTokens';
import { PlusIcon } from '../../icons/MonolineIcons';
import { McpCliSyncPills } from '../../settings/McpCliSyncPills';
import { McpPreflightBadgeAndTools } from '../../settings/McpPreflightBadgeAndTools';

const QUICK_SOURCE_LABELS: Readonly<Record<McpDiscoverySource, string>> = {
  heterarchy_builtin: 'Heterarchy',
  codex_global: 'Codex',
  claude_global: 'Claude',
  antigravity_global: 'Gemini',
  workspace_config: '.mcp.json',
};

function statusDotTone(
  server: ConsoleMcpServerItem,
  preflight: McpServerPreflightItem | undefined,
): string {
  if (!server.enabled) return 'bg-[var(--muted-foreground)]/40';
  if (preflight?.status === 'ready') return 'bg-[var(--success)]';
  if (preflight?.status === 'auth_pending' || preflight?.status === 'not_synced') {
    return 'bg-[var(--warning)]';
  }
  if (preflight?.status === 'unavailable' || preflight?.status === 'unverified') {
    return 'bg-[var(--error)]';
  }
  return 'bg-[var(--muted-foreground)]/60';
}

export function McpQuickRegisteredList({
  servers,
  preflightById,
  cliSyncById,
  activeCli,
  loading,
  busy,
  online,
  syncingCliKey,
  onToggleEnabled,
  onToggleCli,
  onConnectAllClis,
}: {
  readonly servers: readonly ConsoleMcpServerItem[];
  readonly preflightById: ReadonlyMap<string, McpServerPreflightItem>;
  readonly cliSyncById: ReadonlyMap<string, McpServerCliSyncStatusItem>;
  readonly activeCli: McpCliEngineTarget | null;
  readonly loading: boolean;
  readonly busy: boolean;
  readonly online: boolean;
  readonly syncingCliKey: string | null;
  readonly onToggleEnabled: (server: ConsoleMcpServerItem) => void;
  readonly onToggleCli: (serverId: string, cli: McpCliEngineTarget, nextConnected: boolean) => void;
  readonly onConnectAllClis: (serverId: string) => void;
}): ReactElement {
  const { t } = useTranslation();

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-[var(--muted-foreground)]">
          {t('mcpQuick.registeredHeading')}
        </span>
        <span className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
          {servers.length}
        </span>
      </div>
      {loading && servers.length === 0 ? (
        <p className="py-2 text-xs text-[var(--muted-foreground)]">{t('mcpQuick.loading')}</p>
      ) : servers.length === 0 ? (
        <p className="rounded-xl bg-[var(--sidebar)] px-3 py-2 text-xs text-[var(--muted-foreground)]">
          {t('mcpQuick.emptyRegistered')}
        </p>
      ) : (
        <div className="space-y-2">
          {servers.map((server) => {
            const pf = preflightById.get(server.serverId);
            return (
              <div
                key={server.serverId}
                data-testid={`mcp-quick-row-${server.serverId}`}
                className="space-y-2 rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className={`size-2 shrink-0 rounded-full ${statusDotTone(server, pf)}`}
                    />
                    <span className="truncate font-mono text-xs font-semibold text-[var(--foreground)]">
                      {server.displayName}
                    </span>
                    <span className="shrink-0 rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 text-[11px] text-[var(--muted-foreground)]">
                      {t(server.scope === 'workspace' ? 'mcpQuick.scopeFolderShort' : 'mcpQuick.scopeGlobalShort')}
                    </span>
                  </div>
                  <button
                    type="button"
                    data-testid={`mcp-quick-toggle-${server.serverId}`}
                    disabled={busy || !online}
                    onClick={() => { onToggleEnabled(server); }}
                    className={`shrink-0 rounded-full border border-[var(--card-border)] bg-[var(--card)] px-2 py-0.5 text-[11px] font-medium text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors duration-150 cursor-pointer disabled:opacity-45 ${TW_FOCUS_RING}`}
                  >
                    {t(server.enabled ? 'mcpCatalog.toggleOn' : 'mcpCatalog.toggleOff')}
                  </button>
                </div>

                <McpPreflightBadgeAndTools
                  serverId={server.serverId}
                  preflight={pf}
                  loading={loading}
                  compact
                />

                <McpCliSyncPills
                  serverId={server.serverId}
                  status={cliSyncById.get(server.serverId)}
                  activeCli={activeCli}
                  syncingKey={syncingCliKey}
                  disabled={busy || !online}
                  compact
                  onToggleCli={(cli, nextConnected) => {
                    onToggleCli(server.serverId, cli, nextConnected);
                  }}
                  onConnectAll={() => {
                    onConnectAllClis(server.serverId);
                  }}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function McpQuickDiscoveredList({
  candidates,
  busy,
  online,
  onImportOne,
  onBulkImport,
}: {
  readonly candidates: readonly DiscoveredMcpCandidateItem[];
  readonly busy: boolean;
  readonly online: boolean;
  readonly onImportOne: (candidate: DiscoveredMcpCandidateItem, clis: readonly McpCliEngineTarget[]) => void;
  readonly onBulkImport: (clis: readonly McpCliEngineTarget[]) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (candidates.length === 0) return null;

  return (
    <div className="space-y-2 border-t border-[var(--card-border)] pt-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-[var(--muted-foreground)]">
          {t('mcpQuick.discoveredHeading')} ({candidates.length})
        </span>
        <button
          type="button"
          data-testid="mcp-quick-bulk-import-btn"
          disabled={busy || !online}
          onClick={() => { onBulkImport(ALL_MCP_CLI_TARGETS); }}
          className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer py-0.5 text-[11px]`}
        >
          <PlusIcon className="size-3 shrink-0" />
          <span>{t('mcpQuick.connectAllDiscovered')}</span>
        </button>
      </div>
      <div className="space-y-1.5">
        {candidates.map((candidate) => (
          <div
            key={`${candidate.source}:${candidate.serverId}`}
            data-testid={`mcp-quick-candidate-${candidate.serverId}`}
            className="flex items-center justify-between gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-2.5 py-2"
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate font-mono text-xs font-medium text-[var(--foreground)]">
                {candidate.displayName}
              </span>
              <span className="shrink-0 rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-1.5 py-0.5 text-[11px] text-[var(--muted-foreground)]">
                {QUICK_SOURCE_LABELS[candidate.source]}
              </span>
            </div>
            <button
              type="button"
              data-testid={`mcp-quick-import-${candidate.serverId}`}
              disabled={busy || !online}
              onClick={() => { onImportOne(candidate, ALL_MCP_CLI_TARGETS); }}
              className={`shrink-0 rounded-full bg-[var(--foreground)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--background)] hover:opacity-90 disabled:opacity-45 transition-opacity duration-150 cursor-pointer ${TW_FOCUS_RING}`}
            >
              {t('mcpQuick.connectOne')}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
