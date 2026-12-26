import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  ConsoleMcpServerItem,
  DiscoveredMcpCandidateItem,
  McpAccessClass,
  McpCliEngineTarget,
  McpServerCliSyncStatusItem,
  McpServerPreflightItem,
} from '../../../api/types';
import { TW_FOCUS_RING } from '../../../styles/twTokens';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ClaudeBadgeIcon,
  CloseIcon,
  CodexBadgeIcon,
  GeminiBadgeIcon,
  PlugIcon,
  PlusIcon,
  RefreshIcon,
  SettingsIcon,
} from '../../icons/MonolineIcons';
import { McpQuickPasteBox } from '../../settings/McpQuickPasteBox';
import type { ParsedQuickMcpDraft } from '../../settings/mcpQuickPasteParser';
import { McpQuickDiscoveredList, McpQuickRegisteredList } from './McpQuickServerRows';

const ACTIVE_CLI_LABELS: Readonly<Record<McpCliEngineTarget, string>> = {
  codex: 'Codex',
  claude: 'Claude',
  gemini: 'Gemini',
};

function ActiveCliPill({ cli }: { readonly cli: McpCliEngineTarget }): ReactElement {
  const { t } = useTranslation();
  return (
    <span
      data-testid="mcp-quick-active-cli"
      className="inline-flex items-center gap-1 rounded-full bg-[var(--link-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--link)]"
    >
      {cli === 'claude' ? (
        <ClaudeBadgeIcon className="size-3 shrink-0" />
      ) : cli === 'gemini' ? (
        <GeminiBadgeIcon className="size-3 shrink-0" />
      ) : (
        <CodexBadgeIcon className="size-3 shrink-0" />
      )}
      <span>{t('mcpQuick.activeCliBadge', { cli: ACTIVE_CLI_LABELS[cli] })}</span>
    </span>
  );
}

export interface McpQuickConnectPopoverProps {
  readonly scopeTitle: string;
  readonly activeCli: McpCliEngineTarget | null;
  readonly servers: readonly ConsoleMcpServerItem[];
  readonly unregisteredCandidates: readonly DiscoveredMcpCandidateItem[];
  readonly preflightById: ReadonlyMap<string, McpServerPreflightItem>;
  readonly cliSyncById: ReadonlyMap<string, McpServerCliSyncStatusItem>;
  readonly loading: boolean;
  readonly busy: boolean;
  readonly online: boolean;
  readonly syncingCliKey: string | null;
  readonly errorText: string | null;
  readonly placementClass: string;
  readonly onRefresh: () => void;
  readonly onClose: () => void;
  readonly onOpenFullSettings?: (() => void) | undefined;
  readonly onToggleEnabled: (server: ConsoleMcpServerItem) => void;
  readonly onToggleCli: (serverId: string, cli: McpCliEngineTarget, nextConnected: boolean) => void;
  readonly onConnectAllClis: (serverId: string) => void;
  readonly onImportCandidate: (
    candidate: DiscoveredMcpCandidateItem,
    targetClis: readonly McpCliEngineTarget[],
  ) => void;
  readonly onBulkImport: (targetClis: readonly McpCliEngineTarget[]) => void;
  readonly onQuickConnect: (
    drafts: readonly ParsedQuickMcpDraft[],
    accessClass: McpAccessClass,
    targetClis: readonly McpCliEngineTarget[],
  ) => Promise<boolean>;
}

export function McpQuickConnectPopover({
  scopeTitle,
  activeCli,
  servers,
  unregisteredCandidates,
  preflightById,
  cliSyncById,
  loading,
  busy,
  online,
  syncingCliKey,
  errorText,
  placementClass,
  onRefresh,
  onClose,
  onOpenFullSettings,
  onToggleEnabled,
  onToggleCli,
  onConnectAllClis,
  onImportCandidate,
  onBulkImport,
  onQuickConnect,
}: McpQuickConnectPopoverProps): ReactElement {
  const { t } = useTranslation();
  const [quickPasteOpen, setQuickPasteOpen] = useState(false);

  return (
    <div
      role="dialog"
      aria-label={scopeTitle}
      data-testid="mcp-quick-popover"
      className={`absolute z-50 w-[min(28rem,calc(100vw-2rem))] rounded-3xl bg-[var(--card)] shadow-[var(--shadow-modal)] ring-1 ring-[var(--border)] overflow-hidden text-left ${placementClass}`}
    >
      <header className="flex items-start justify-between gap-2 border-b border-[var(--card-border)] px-4 py-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-1.5">
            <PlugIcon className="size-3.5 shrink-0 text-[var(--link)]" />
            <h4 className="truncate text-xs font-semibold text-[var(--foreground)]">{scopeTitle}</h4>
          </div>
          {activeCli !== null ? <ActiveCliPill cli={activeCli} /> : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            data-testid="mcp-quick-refresh-btn"
            disabled={!online || loading || busy}
            onClick={onRefresh}
            className={`inline-flex items-center gap-1 rounded-full bg-[var(--secondary)] px-2 py-1 text-[11px] font-medium text-[var(--foreground)] hover:bg-[var(--secondary-hover)] disabled:opacity-45 transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
          >
            <RefreshIcon className="size-3 shrink-0" />
            <span>{t('mcpQuick.recheck')}</span>
          </button>
          {onOpenFullSettings !== undefined ? (
            <button
              type="button"
              data-testid="mcp-quick-open-settings-btn"
              onClick={() => {
                onClose();
                onOpenFullSettings();
              }}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium text-[var(--link)] hover:bg-[var(--link-soft)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
            >
              <SettingsIcon className="size-3 shrink-0" />
              <span>{t('mcpQuick.openFullSettings')}</span>
            </button>
          ) : null}
          <button
            type="button"
            aria-label={t('mcpQuick.closeAria')}
            onClick={onClose}
            className={`rounded-full p-1 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
          >
            <CloseIcon className="size-3.5" />
          </button>
        </div>
      </header>

      <div className="max-h-[68vh] space-y-3 overflow-y-auto codex-scroll px-4 py-3">
        {!online ? (
          <p className="rounded-xl bg-[var(--sidebar)] px-3 py-2 text-xs text-[var(--muted-foreground)]">
            {t('mcpQuick.offlineNote')}
          </p>
        ) : null}
        {errorText !== null ? (
          <p role="alert" data-testid="mcp-quick-error" className="rounded-xl bg-[var(--error-soft)] px-3 py-2 text-xs text-[var(--error)]">
            {errorText}
          </p>
        ) : null}

        <McpQuickRegisteredList
          servers={servers}
          preflightById={preflightById}
          cliSyncById={cliSyncById}
          activeCli={activeCli}
          loading={loading}
          busy={busy}
          online={online}
          syncingCliKey={syncingCliKey}
          onToggleEnabled={onToggleEnabled}
          onToggleCli={onToggleCli}
          onConnectAllClis={onConnectAllClis}
        />

        <McpQuickDiscoveredList
          candidates={unregisteredCandidates}
          busy={busy}
          online={online}
          onImportOne={onImportCandidate}
          onBulkImport={onBulkImport}
        />

        <div className="border-t border-[var(--card-border)] pt-2.5 space-y-2">
          <button
            type="button"
            aria-expanded={quickPasteOpen}
            data-testid="mcp-quick-paste-toggle"
            onClick={() => { setQuickPasteOpen((prev) => !prev); }}
            className={`inline-flex items-center gap-1.5 text-xs font-medium text-[var(--foreground)] hover:text-[var(--link)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
          >
            {quickPasteOpen ? (
              <ChevronDownIcon className="size-3.5 shrink-0" />
            ) : (
              <ChevronRightIcon className="size-3.5 shrink-0" />
            )}
            <PlusIcon className="size-3 shrink-0" />
            <span>{t('mcpQuick.quickAddToggle')}</span>
          </button>
          {quickPasteOpen ? (
            <McpQuickPasteBox
              busy={busy}
              disabled={!online}
              compact
              onQuickConnect={onQuickConnect}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
