import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ALL_MCP_CLI_TARGETS,
  type McpCliEngineTarget,
  type McpServerCliSyncStatusItem,
} from '../../api/types';
import { TW_FOCUS_RING } from '../../styles/twTokens';
import { CheckIcon, ClaudeBadgeIcon, CodexBadgeIcon, GeminiBadgeIcon } from '../icons/MonolineIcons';

const CLI_LABELS: Readonly<Record<McpCliEngineTarget, string>> = {
  codex: 'Codex',
  claude: 'Claude',
  gemini: 'Gemini',
};

function CliBrandIcon({ cli, className }: { readonly cli: McpCliEngineTarget; readonly className: string }): ReactElement {
  if (cli === 'claude') return <ClaudeBadgeIcon className={className} />;
  if (cli === 'gemini') return <GeminiBadgeIcon className={className} />;
  return <CodexBadgeIcon className={className} />;
}

export interface McpCliTargetSelectorProps {
  readonly selectedClis: readonly McpCliEngineTarget[];
  readonly onChange: (next: readonly McpCliEngineTarget[]) => void;
  readonly label?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly compact?: boolean | undefined;
  readonly testIdPrefix?: string | undefined;
}

export function McpCliTargetSelector({
  selectedClis,
  onChange,
  label,
  disabled = false,
  compact = false,
  testIdPrefix = 'mcp-cli-target',
}: McpCliTargetSelectorProps): ReactElement {
  const toggleTarget = (cli: McpCliEngineTarget): void => {
    const next = selectedClis.includes(cli)
      ? selectedClis.filter((item) => item !== cli)
      : ALL_MCP_CLI_TARGETS.filter((item) => item === cli || selectedClis.includes(item));
    onChange(next);
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {label ? <span className="text-[11px] font-medium text-[var(--muted-foreground)]">{label}</span> : null}
      <div className="inline-flex flex-wrap items-center gap-1" role="group" aria-label={label ?? 'CLI'}>
        {ALL_MCP_CLI_TARGETS.map((cli) => {
          const selected = selectedClis.includes(cli);
          return (
            <button
              key={cli}
              type="button"
              disabled={disabled}
              aria-pressed={selected}
              data-testid={`${testIdPrefix}-${cli}`}
              onClick={() => { toggleTarget(cli); }}
              className={`inline-flex items-center gap-1 rounded-full border font-medium text-[11px] transition-colors duration-150 cursor-pointer disabled:opacity-45 ${
                compact ? 'px-2 py-0.5' : 'px-2.5 py-1'
              } ${TW_FOCUS_RING} ${
                selected
                  ? 'border-[var(--link)]/45 bg-[var(--link-soft)] text-[var(--link)]'
                  : 'border-[var(--card-border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]'
              }`}
            >
              <CliBrandIcon cli={cli} className="size-3 shrink-0" />
              <span>{CLI_LABELS[cli]}</span>
              {selected ? <CheckIcon className="size-3 shrink-0" /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface McpCliSyncPillsProps {
  readonly serverId: string;
  readonly status: McpServerCliSyncStatusItem | undefined;
  readonly activeCli?: McpCliEngineTarget | null | undefined;
  readonly syncingKey?: string | null | undefined;
  readonly disabled?: boolean | undefined;
  readonly compact?: boolean | undefined;
  readonly onToggleCli: (cli: McpCliEngineTarget, nextConnected: boolean) => void;
  readonly onConnectAll?: (() => void) | undefined;
}

export function McpCliSyncPills({
  serverId,
  status,
  activeCli = null,
  syncingKey = null,
  disabled = false,
  compact = false,
  onToggleCli,
  onConnectAll,
}: McpCliSyncPillsProps): ReactElement {
  const { t } = useTranslation();
  const allConnected = status !== undefined && status.codex && status.claude && status.gemini;
  const anyRowSyncing = syncingKey === `${serverId}:all`;

  return (
    <div data-testid={`mcp-cli-sync-group-${serverId}`} className="flex flex-wrap items-center gap-1.5">
      {!compact ? (
        <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
          {t('mcpCatalog.cliSyncGroupLabel')}
        </span>
      ) : null}
      {ALL_MCP_CLI_TARGETS.map((cli) => {
        const connected = status?.[cli] === true;
        const isActive = activeCli === cli;
        const isSyncing = anyRowSyncing || syncingKey === `${serverId}:${cli}`;
        const label = CLI_LABELS[cli];
        return (
          <button
            key={cli}
            type="button"
            disabled={disabled || isSyncing}
            aria-pressed={connected}
            data-connected={connected ? 'true' : 'false'}
            data-active-cli={isActive ? 'true' : 'false'}
            data-testid={`mcp-cli-pill-${serverId}-${cli}`}
            title={t(connected ? 'mcpCatalog.cliSyncConnectedTitle' : 'mcpCatalog.cliSyncDisconnectedTitle', { cli: label })}
            onClick={() => { onToggleCli(cli, !connected); }}
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 cursor-pointer disabled:opacity-45 ${TW_FOCUS_RING} ${
              connected
                ? 'border-[var(--success)]/35 bg-[var(--success-soft)] text-[var(--success)]'
                : 'border-[var(--card-border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]'
            } ${isActive ? 'ring-1 ring-[var(--link)]/60' : ''}`}
          >
            <CliBrandIcon cli={cli} className="size-3 shrink-0" />
            <span>{label}</span>
            {connected ? <CheckIcon className="size-3 shrink-0" /> : null}
          </button>
        );
      })}
      {!allConnected && onConnectAll !== undefined ? (
        <button
          type="button"
          disabled={disabled || anyRowSyncing}
          data-testid={`mcp-cli-connect-all-${serverId}`}
          onClick={onConnectAll}
          className={`inline-flex items-center rounded-full border border-[var(--card-border)] bg-[var(--secondary)] px-2 py-0.5 text-[11px] font-medium text-[var(--foreground)] hover:bg-[var(--secondary-hover)] transition-colors duration-150 cursor-pointer disabled:opacity-45 ${TW_FOCUS_RING}`}
        >
          {t('mcpCatalog.cliSyncConnectAll')}
        </button>
      ) : null}
    </div>
  );
}
