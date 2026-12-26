import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  ConsoleMcpRegistryProbeResponse,
  ConsoleMcpRegistryProbeStatus,
  ConsoleMcpServerItem,
  ConsoleProjectItem,
  McpCliEngineTarget,
  McpServerCliSyncStatusItem,
  McpServerPreflightItem,
} from '../../api/types';
import { TW_BTN_SECONDARY, TW_FOCUS_RING } from '../../styles/twTokens';
import { EditPencilIcon, FolderClosedIcon, TrashIcon } from '../icons/MonolineIcons';
import { McpCliSyncPills } from './McpCliSyncPills';
import { McpPreflightBadgeAndTools } from './McpPreflightBadgeAndTools';
import { resolveWorkspaceNames, type McpCatalogScopeMode } from './mcpCatalogDataOps';

type McpProbeState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'checking' }
  | { readonly kind: 'result'; readonly response: ConsoleMcpRegistryProbeResponse }
  | { readonly kind: 'error' };

const MCP_PROBE_STATUS_COPY = {
  ready: 'mcpCatalog.probeReady',
  auth_pending: 'mcpCatalog.probeAuthPending',
  unverified: 'mcpCatalog.probeUnverified',
  unavailable: 'mcpCatalog.probeUnavailable',
  not_synced: 'mcpCatalog.probeNotSynced',
  disabled: 'mcpCatalog.probeDisabled',
} as const satisfies Record<ConsoleMcpRegistryProbeStatus, string>;

const MCP_PROBE_STATUS_CLASSES: Readonly<Record<ConsoleMcpRegistryProbeStatus, string>> = {
  ready: 'text-[var(--success)]',
  auth_pending: 'text-[var(--warning)]',
  unverified: 'text-[var(--warning)]',
  unavailable: 'text-[var(--muted-foreground)]',
  not_synced: 'text-[var(--warning)]',
  disabled: 'text-[var(--muted-foreground)]',
};

type McpProbeHandler = (
  serverId: string,
  workspaceId: string | null,
  signal: AbortSignal,
) => Promise<ConsoleMcpRegistryProbeResponse>;

function useMcpServerProbe(
  onProbeServer: McpProbeHandler | undefined,
  serverId: string,
  workspaceId: string | null,
  online: boolean,
  busy: boolean,
): {
  readonly state: McpProbeState;
  readonly check: () => Promise<void>;
  readonly reset: () => void;
} {
  const [state, setState] = useState<McpProbeState>({ kind: 'idle' });
  const controllerRef = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [],
  );
  const check = async (): Promise<void> => {
    if (onProbeServer === undefined || !online || busy || state.kind === 'checking') return;
    const controller = new AbortController();
    controllerRef.current?.abort();
    controllerRef.current = controller;
    setState({ kind: 'checking' });
    try {
      const response = await onProbeServer(serverId, workspaceId, controller.signal);
      if (!controller.signal.aborted) setState({ kind: 'result', response });
    } catch {
      if (!controller.signal.aborted) setState({ kind: 'error' });
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
    }
  };
  const reset = (): void => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setState({ kind: 'idle' });
  };
  return { state, check, reset };
}

function McpServerProbeStatus({
  serverId,
  state,
}: {
  readonly serverId: string;
  readonly state: McpProbeState;
}): ReactElement | null {
  const { t } = useTranslation();
  switch (state.kind) {
    case 'idle':
      return null;
    case 'checking':
      return (
        <div className="basis-full min-w-0">
          <p
            data-testid={`mcp-probe-status-${serverId}`}
            role="status"
            aria-live="polite"
            className="min-w-0 whitespace-normal break-words text-[11px] text-[var(--muted-foreground)]"
          >
            {t('mcpCatalog.probeChecking')}
          </p>
        </div>
      );
    case 'result':
      return (
        <div className="basis-full min-w-0">
          <p
            data-testid={`mcp-probe-status-${serverId}`}
            data-state={state.response.status}
            role="status"
            aria-live="polite"
            className="min-w-0 whitespace-normal break-words text-[11px]"
          >
            <span className={`font-semibold ${MCP_PROBE_STATUS_CLASSES[state.response.status]}`}>
              {t(MCP_PROBE_STATUS_COPY[state.response.status])}
            </span>
            {state.response.toolsCount !== null ? (
              <span className="ml-2 text-[var(--muted-foreground)]">
                {t('mcpCatalog.probeToolsCount', { count: state.response.toolsCount })}
              </span>
            ) : null}
          </p>
        </div>
      );
    case 'error':
      return (
        <div className="basis-full min-w-0">
          <p
            data-testid={`mcp-probe-error-${serverId}`}
            role="alert"
            className="min-w-0 whitespace-normal break-words text-[11px] text-[var(--error)]"
          >
            {t('mcpCatalog.probeError')}
          </p>
        </div>
      );
  }
}

type McpServerProbeController = ReturnType<typeof useMcpServerProbe>;

interface McpServerRowActionsProps {
  readonly server: ConsoleMcpServerItem;
  readonly busy: boolean;
  readonly online: boolean;
  readonly probeAvailable: boolean;
  readonly probe: McpServerProbeController;
  readonly isMultiFolderUnbind: boolean;
  readonly onToggleEnabled: (server: ConsoleMcpServerItem) => void;
  readonly onEdit: (server: ConsoleMcpServerItem) => void;
  readonly onDelete: (server: ConsoleMcpServerItem) => void;
}

function McpServerRowActions({
  server,
  busy,
  online,
  probeAvailable,
  probe,
  isMultiFolderUnbind,
  onToggleEnabled,
  onEdit,
  onDelete,
}: McpServerRowActionsProps): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
      {probeAvailable ? (
        <button
          type="button"
          data-testid={`mcp-probe-btn-${server.serverId}`}
          disabled={!online || busy || probe.state.kind === 'checking'}
          onClick={() => {
            void probe.check();
          }}
          className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer`}
        >
          {t(probe.state.kind === 'checking' ? 'mcpCatalog.probeChecking' : 'mcpCatalog.probeServer')}
        </button>
      ) : null}
      <button
        type="button"
        data-testid={`mcp-toggle-btn-${server.serverId}`}
        disabled={busy}
        onClick={() => {
          probe.reset();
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
          probe.reset();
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
          probe.reset();
          onDelete(server);
        }}
        className={`${TW_BTN_SECONDARY} ${TW_FOCUS_RING} cursor-pointer text-[var(--error)]`}
      >
        <TrashIcon className="size-3 shrink-0" />
        <span>{t(isMultiFolderUnbind ? 'mcpCatalog.unbindFromFolder' : 'mcpCatalog.delete')}</span>
      </button>
    </div>
  );
}

export interface McpServerRowProps {
  readonly scopeMode: McpCatalogScopeMode;
  readonly server: ConsoleMcpServerItem;
  readonly projects: readonly ConsoleProjectItem[];
  readonly activeWorkspaceId?: string | null | undefined;
  readonly activeProjectName?: string | null | undefined;
  readonly busy: boolean;
  readonly online: boolean;
  readonly preflight?: McpServerPreflightItem | undefined;
  readonly preflightLoading?: boolean | undefined;
  readonly cliSyncStatus?: McpServerCliSyncStatusItem | undefined;
  readonly syncingCliKey?: string | null | undefined;
  readonly onToggleCli?: ((serverId: string, cli: McpCliEngineTarget, nextConnected: boolean) => void) | undefined;
  readonly onConnectAllClis?: ((serverId: string) => void) | undefined;
  readonly onProbeServer?: McpProbeHandler | undefined;
  readonly onToggleEnabled: (server: ConsoleMcpServerItem) => void;
  readonly onEdit: (server: ConsoleMcpServerItem) => void;
  readonly onDelete: (server: ConsoleMcpServerItem) => void;
}

function McpServerRowPreflightAndCli({
  serverId,
  preflight,
  preflightLoading,
  cliSyncStatus,
  syncingCliKey,
  busy,
  online,
  onToggleCli,
  onConnectAllClis,
}: {
  readonly serverId: string;
  readonly preflight: McpServerPreflightItem | undefined;
  readonly preflightLoading: boolean;
  readonly cliSyncStatus: McpServerCliSyncStatusItem | undefined;
  readonly syncingCliKey: string | null | undefined;
  readonly busy: boolean;
  readonly online: boolean;
  readonly onToggleCli?: ((serverId: string, cli: McpCliEngineTarget, nextConnected: boolean) => void) | undefined;
  readonly onConnectAllClis?: ((serverId: string) => void) | undefined;
}): ReactElement {
  return (
    <>
      {preflight !== undefined || preflightLoading ? (
        <McpPreflightBadgeAndTools
          serverId={serverId}
          preflight={preflight}
          loading={preflightLoading}
        />
      ) : null}
      {onToggleCli !== undefined ? (
        <McpCliSyncPills
          serverId={serverId}
          status={cliSyncStatus}
          syncingKey={syncingCliKey}
          disabled={busy || !online}
          onToggleCli={(cli, nextConnected) => {
            onToggleCli(serverId, cli, nextConnected);
          }}
          onConnectAll={
            onConnectAllClis !== undefined
              ? () => { onConnectAllClis(serverId); }
              : undefined
          }
        />
      ) : null}
    </>
  );
}

export function McpServerRow({
  scopeMode,
  server,
  projects,
  activeWorkspaceId,
  activeProjectName,
  busy,
  online,
  preflight,
  preflightLoading = false,
  cliSyncStatus,
  syncingCliKey,
  onToggleCli,
  onConnectAllClis,
  onProbeServer,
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
  const probeWorkspaceId = scopeMode === 'project' ? activeWorkspaceId?.trim() || null : null;
  const probe = useMcpServerProbe(onProbeServer, server.serverId, probeWorkspaceId, online, busy);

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
        {server.pinnedTools.length > 0 ? (
          <div
            data-testid={`mcp-pinned-tools-${server.serverId}`}
            className="flex flex-wrap items-center gap-1"
          >
            <span className="text-[11px] text-[var(--muted-foreground)]">
              {t('mcpCatalog.pinnedToolsHeading')}
            </span>
            {server.pinnedTools.map((pin, index) => (
              <span
                key={`${server.serverId}-${pin.toolName}-${String(index)}`}
                title={pin.inputSchemaHash}
                className="rounded-lg border border-[var(--card-border)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]"
              >
                {pin.toolName} · {t(pin.access === 'READ' ? 'mcpCatalog.pinnedToolAccessRead' : 'mcpCatalog.pinnedToolAccessWrite')} · {pin.inputSchemaHash.slice(0, 12)}
              </span>
            ))}
          </div>
        ) : null}
        {server.description.length > 0 ? (
          <p className="text-[11px] text-[var(--muted-foreground)]">{server.description}</p>
        ) : null}
        <McpServerRowPreflightAndCli
          serverId={server.serverId}
          preflight={preflight}
          preflightLoading={preflightLoading}
          cliSyncStatus={cliSyncStatus}
          syncingCliKey={syncingCliKey}
          busy={busy}
          online={online}
          onToggleCli={onToggleCli}
          onConnectAllClis={onConnectAllClis}
        />
      </div>

      <McpServerRowActions
        server={server}
        busy={busy}
        online={online}
        probeAvailable={onProbeServer !== undefined}
        probe={probe}
        isMultiFolderUnbind={isMultiFolderUnbind}
        onToggleEnabled={onToggleEnabled}
        onEdit={onEdit}
        onDelete={onDelete}
      />
      <McpServerProbeStatus serverId={server.serverId} state={probe.state} />
    </div>
  );
}
