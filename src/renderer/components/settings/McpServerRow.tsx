import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConsoleMcpServerItem, ConsoleProjectItem } from '../../api/types';
import { TW_BTN_SECONDARY, TW_FOCUS_RING } from '../../styles/twTokens';
import { EditPencilIcon, FolderClosedIcon, TrashIcon } from '../icons/MonolineIcons';
import { resolveWorkspaceNames, type McpCatalogScopeMode } from './mcpCatalogDataOps';

export interface McpServerRowProps {
  readonly scopeMode: McpCatalogScopeMode;
  readonly server: ConsoleMcpServerItem;
  readonly projects: readonly ConsoleProjectItem[];
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeProjectName?: string | null | undefined;
  readonly busy: boolean;
  readonly onToggleEnabled: (server: ConsoleMcpServerItem) => void;
  readonly onEdit: (server: ConsoleMcpServerItem) => void;
  readonly onDelete: (server: ConsoleMcpServerItem) => void;
}

export function McpServerRow({
  scopeMode,
  server,
  projects,
  activeWorkspaceId,
  activeProjectName,
  busy,
  onToggleEnabled,
  onEdit,
  onDelete,
}: McpServerRowProps): ReactElement {
  const { t } = useTranslation();
  const isReadOnly = server.accessClass === 'read_only';
  const isWorkspaceScoped = server.scope === 'workspace';
  const isMultiFolderUnbind = scopeMode === 'project' && server.workspaceIds.length > 1;
  const scopeLabel = isWorkspaceScoped
    ? t('mcpCatalog.scopeWorkspaceBadge', {
        names: resolveWorkspaceNames(
          server.workspaceIds,
          projects,
          activeWorkspaceId,
          activeProjectName,
        ),
      })
    : t('mcpCatalog.scopeGlobalBadge');

  return (
    <div
      data-testid={`mcp-catalog-row-${server.serverId}`}
      className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-3 text-xs"
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono font-semibold text-[var(--foreground)]">
            {server.displayName}
          </span>
          <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
            {server.serverId}
          </span>
          <span
            data-testid={`mcp-scope-badge-${server.serverId}`}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
              isWorkspaceScoped
                ? 'bg-[var(--link-soft)] text-[var(--link)]'
                : 'bg-[var(--secondary)] text-[var(--foreground)]'
            }`}
          >
            {isWorkspaceScoped ? <FolderClosedIcon className="size-3 shrink-0" /> : null}
            <span>{scopeLabel}</span>
          </span>
          <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--foreground)]">
            {server.transport}
          </span>
          <span
            data-testid={`mcp-access-badge-${server.serverId}`}
            className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
              isReadOnly
                ? 'bg-[var(--success-soft)] text-[var(--success)]'
                : 'bg-[var(--warning-soft)] text-[var(--warning)]'
            }`}
          >
            {server.accessClass}
          </span>
          {!server.enabled ? (
            <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 text-[11px] text-[var(--muted-foreground)]">
              {t('mcpCatalog.disabledBadge')}
            </span>
          ) : null}
        </div>
        <p className="truncate font-mono text-[11px] text-[var(--muted-foreground)]">
          {server.transport === 'stdio'
            ? `${server.command ?? ''} ${server.args.join(' ')}`.trim()
            : (server.url ?? '')}
        </p>
        {server.envKeys.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1">
            {server.envKeys.map((key) => (
              <span
                key={key}
                className="rounded-lg border border-[var(--card-border)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]"
              >
                {key}
              </span>
            ))}
          </div>
        ) : null}
        {server.description.length > 0 ? (
          <p className="text-[11px] text-[var(--muted-foreground)]">{server.description}</p>
        ) : null}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-testid={`mcp-toggle-btn-${server.serverId}`}
          disabled={busy}
          onClick={() => {
            onToggleEnabled(server);
          }}
          className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
        >
          {t(server.enabled ? 'mcpCatalog.toggleOn' : 'mcpCatalog.toggleOff')}
        </button>
        <button
          type="button"
          data-testid={`mcp-edit-btn-${server.serverId}`}
          disabled={busy}
          onClick={() => {
            onEdit(server);
          }}
          className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
        >
          <EditPencilIcon className="size-3 shrink-0" />
          <span>{t('mcpCatalog.edit')}</span>
        </button>
        <button
          type="button"
          data-testid={`mcp-delete-btn-${server.serverId}`}
          disabled={busy}
          onClick={() => {
            onDelete(server);
          }}
          className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer text-[var(--error)]`}
        >
          <TrashIcon className="size-3 shrink-0" />
          <span>{t(isMultiFolderUnbind ? 'mcpCatalog.unbindFromFolder' : 'mcpCatalog.delete')}</span>
        </button>
      </div>
    </div>
  );
}
