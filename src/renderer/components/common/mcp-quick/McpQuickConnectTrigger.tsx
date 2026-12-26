import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { McpCliEngineTarget } from '../../../api/types';
import { TW_FOCUS_RING } from '../../../styles/twTokens';
import { PlugIcon } from '../../icons/MonolineIcons';
import type { McpCatalogClient } from '../../settings/mcpCatalogDataOps';
import { McpQuickConnectPopover } from './McpQuickConnectPopover';
import { useMcpQuickConnect } from './useMcpQuickConnect';

export type McpQuickPopoverPlacement = 'top-left' | 'bottom-right' | 'bottom-left';

export interface McpQuickConnectTriggerProps {
  readonly workspaceId?: string | null | undefined;
  readonly workspaceName?: string | null | undefined;
  readonly activeCli?: McpCliEngineTarget | null | undefined;
  readonly client?: McpCatalogClient | undefined;
  readonly gatewayUrl?: string | undefined;
  readonly online?: boolean | undefined;
  readonly placement?: McpQuickPopoverPlacement | undefined;
  readonly testId?: string | undefined;
  readonly onOpenFullSettings?: (() => void) | undefined;
}

const PLACEMENT_CLASSES: Readonly<Record<McpQuickPopoverPlacement, string>> = {
  'top-left': 'bottom-full left-0 mb-2',
  'bottom-right': 'top-full right-0 mt-2',
  'bottom-left': 'top-full left-0 mt-2',
};

export function McpQuickConnectTrigger({
  workspaceId,
  workspaceName,
  activeCli = null,
  client,
  gatewayUrl,
  online = true,
  placement = 'bottom-right',
  testId = 'mcp-quick-trigger',
  onOpenFullSettings,
}: McpQuickConnectTriggerProps): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const quick = useMcpQuickConnect({
    open,
    workspaceId,
    client,
    gatewayUrl,
    online,
  });

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event: MouseEvent): void => {
      const target = event.target;
      if (target instanceof Node && containerRef.current && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const trimmedName = workspaceName?.trim() ?? '';
  const scopeTitle =
    trimmedName.length > 0
      ? t('mcpQuick.scopeWorkspaceTitle', { name: trimmedName })
      : t('mcpQuick.scopeGlobalTitle');
  const triggerLabel = quick.hasLoaded
    ? t('mcpQuick.triggerConnected', { count: quick.connectedCount })
    : t('mcpQuick.triggerLabel');
  const statusDotClass = !online
    ? 'bg-[var(--muted-foreground)]/40'
    : quick.errorCount > 0
      ? 'bg-[var(--error)]'
      : quick.connectedCount > 0
        ? 'bg-[var(--success)]'
        : 'bg-[var(--muted-foreground)]/50';

  return (
    <div ref={containerRef} className="relative inline-flex">
      <button
        type="button"
        data-testid={testId}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t('mcpQuick.triggerAria')}
        onClick={() => {
          setOpen((prev) => !prev);
        }}
        className={`inline-flex items-center gap-1.5 rounded-full border border-[var(--card-border)] bg-[var(--background)] px-2.5 py-1 text-[11px] font-medium text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
      >
        <PlugIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
        <span className="tabular-nums">{triggerLabel}</span>
        <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${statusDotClass}`} />
      </button>

      {open ? (
        <McpQuickConnectPopover
          scopeTitle={scopeTitle}
          activeCli={activeCli}
          servers={quick.scopedServers}
          unregisteredCandidates={quick.unregisteredCandidates}
          preflightById={quick.preflightById}
          cliSyncById={quick.cliSyncById}
          loading={quick.loading}
          busy={quick.busy}
          online={online}
          syncingCliKey={quick.syncingCliKey}
          errorText={quick.errorText}
          placementClass={PLACEMENT_CLASSES[placement]}
          onRefresh={quick.refreshAll}
          onClose={() => { setOpen(false); }}
          onOpenFullSettings={onOpenFullSettings}
          onToggleEnabled={(server) => { void quick.toggleServerEnabled(server); }}
          onToggleCli={(serverId, cli, nextConnected) => {
            void quick.toggleServerCli(serverId, cli, nextConnected);
          }}
          onConnectAllClis={(serverId) => { void quick.connectAllClis(serverId); }}
          onImportCandidate={(candidate, clis) => { void quick.importCandidate(candidate, clis); }}
          onBulkImport={(clis) => { void quick.bulkImportCandidates(clis); }}
          onQuickConnect={quick.quickConnectDrafts}
        />
      ) : null}
    </div>
  );
}
