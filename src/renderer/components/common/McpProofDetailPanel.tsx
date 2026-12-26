import type { ReactElement } from 'react';
import type { McpLiveCallEntry } from '../../api/types/mcpReceipt';
import type {
  McpServerProofStatus,
  ReconciledMcpServerProof,
} from '../../lib/mcpReceiptStreamParser';
import { AlertIcon, CheckIcon } from '../icons/MonolineIcons';

export interface McpProofDetailPanelProps {
  readonly servers: readonly ReconciledMcpServerProof[];
  readonly liveCalls: readonly McpLiveCallEntry[];
  readonly focusedServerId?: string | null | undefined;
}

const SERVER_STATUS_COLOR: Readonly<Record<McpServerProofStatus, string>> = {
  connected: 'text-[var(--success)]',
  unverified: 'text-[var(--warning)]',
  error: 'text-[var(--error)]',
};

function stripServerToolPrefix(serverId: string, rawName: string): string {
  const prefix = `mcp__${serverId}__`;
  return rawName.startsWith(prefix) ? rawName.slice(prefix.length) : rawName;
}

function isAvailableToolCalled(server: ReconciledMcpServerProof, toolName: string): boolean {
  return server.toolsCalled.some(
    (called) => called === toolName || stripServerToolPrefix(server.serverId, called) === toolName,
  );
}

function formatToolCountBadge(server: ReconciledMcpServerProof): string | null {
  if (server.availableTools.length > 0) {
    return `${String(server.availableTools.length)}개`;
  }
  if (server.toolsCount !== null) {
    return `${String(server.toolsCount)} tools`;
  }
  return null;
}

function ServerStatusGlyph({ status }: { readonly status: McpServerProofStatus }): ReactElement {
  if (status === 'connected') {
    return <CheckIcon className="w-3 h-3 shrink-0 text-[var(--success)]" />;
  }
  if (status === 'error') {
    return <AlertIcon className="w-3 h-3 shrink-0 text-[var(--error)]" />;
  }
  return <span className="w-1.5 h-1.5 rounded-full shrink-0 bg-[var(--warning)]" aria-hidden="true" />;
}

function ServerAvailableToolsGroup({
  server,
  highlighted,
}: {
  readonly server: ReconciledMcpServerProof;
  readonly highlighted: boolean;
}): ReactElement {
  const accessLabel = server.readOnlyTools ? 'READ' : 'RW';
  const countBadge = formatToolCountBadge(server);
  const hasError = server.lastError !== null && server.lastError.trim().length > 0;
  const cardBorder = highlighted
    ? 'border-[var(--link)]/45 bg-[var(--background)]'
    : 'border-[var(--card-border)] bg-[var(--background)]/75';

  return (
    <div
      data-testid={`mcp-available-tools-server-${server.serverId}`}
      className={`rounded-xl border px-2.5 py-2 space-y-1.5 ${cardBorder}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <ServerStatusGlyph status={server.proofStatus} />
          <span className={`font-mono font-semibold ${SERVER_STATUS_COLOR[server.proofStatus]}`}>
            {server.serverId}
          </span>
          <span className="px-1.5 py-0.5 rounded-lg bg-[var(--secondary)] font-mono text-[11px] font-semibold text-[var(--foreground)]">
            {accessLabel}
          </span>
        </div>
        {countBadge !== null ? (
          <span className="font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
            {countBadge}
          </span>
        ) : null}
      </div>

      {server.availableTools.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {server.availableTools.map((tool) => {
            const called = isAvailableToolCalled(server, tool);
            return (
              <span
                key={`${server.serverId}-avail-${tool}`}
                data-testid={`mcp-available-tool-${server.serverId}-${tool}`}
                data-tool-called={called ? 'true' : 'false'}
                className={
                  called
                    ? 'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg border border-[var(--success)]/35 bg-[var(--success-soft)] font-mono text-[11px] font-medium text-[var(--success)]'
                    : 'inline-flex items-center px-1.5 py-0.5 rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] font-mono text-[11px] text-[var(--foreground)]'
                }
              >
                {called ? <CheckIcon className="w-3 h-3 shrink-0" /> : null}
                <span>{tool}</span>
              </span>
            );
          })}
        </div>
      ) : hasError ? (
        <p className="flex items-start gap-1.5 font-mono text-[11px] text-[var(--error)]">
          <AlertIcon className="w-3 h-3 shrink-0 mt-0.5" />
          <span className="break-words">{server.lastError}</span>
        </p>
      ) : (
        <p className="text-[11px] text-[var(--muted-foreground)]">
          노출된 도구 없음 / 직접 연결(미열거)
        </p>
      )}
    </div>
  );
}

function McpCalledToolsSummary({
  servers,
}: {
  readonly servers: readonly ReconciledMcpServerProof[];
}): ReactElement | null {
  const calledTools = servers.flatMap((s) =>
    s.toolsCalled.map((tool) => ({ serverId: s.serverId, tool })),
  );
  if (calledTools.length === 0) return null;

  return (
    <div className="space-y-1">
      <div className="font-medium text-[var(--muted-foreground)]">실행된 MCP 도구</div>
      <div className="flex flex-wrap gap-1">
        {calledTools.map((entry) => (
          <span
            key={`${entry.serverId}-${entry.tool}`}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg border border-[var(--success)]/30 bg-[var(--success-soft)] font-mono text-[11px] text-[var(--success)]"
          >
            <CheckIcon className="w-3 h-3 shrink-0" />
            <span>{entry.tool}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function McpRecentCallsTrace({
  liveCalls,
}: {
  readonly liveCalls: readonly McpLiveCallEntry[];
}): ReactElement | null {
  const recentCalls = liveCalls.slice(-8);
  if (recentCalls.length === 0) return null;

  return (
    <div className="space-y-1">
      <div className="font-medium text-[var(--muted-foreground)]">최근 MCP 호출 기록</div>
      <ul className="space-y-1 font-mono">
        {recentCalls.map((call, idx) => (
          <li
            key={`call-${String(call.sequence ?? idx)}-${call.itemType ?? ''}`}
            className="flex flex-wrap items-center gap-1.5 text-[var(--foreground)]"
          >
            <span className="text-[var(--muted-foreground)]">{call.status ?? 'event'}</span>
            <span className="font-semibold">
              {call.itemType ?? call.actionLabel ?? call.eventType}
            </span>
            {call.detail !== null ? (
              <span className="text-[var(--muted-foreground)] break-words">· {call.detail}</span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Expandable detail panel showing per-server available MCP tools, error alerts, and live call trace. */
export function McpProofDetailPanel({
  servers,
  liveCalls,
  focusedServerId = null,
}: McpProofDetailPanelProps): ReactElement {
  const errorServers = servers.filter((s) => s.lastError !== null && s.lastError.trim().length > 0);

  return (
    <div
      data-testid="mcp-proof-details"
      className="mt-1.5 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] px-3 py-2.5 space-y-2.5 text-[11px]"
    >
      {errorServers.length > 0 ? (
        <div className="space-y-1">
          {errorServers.map((server) => (
            <div
              key={`err-${server.serverId}`}
              role="alert"
              className="flex items-start gap-1.5 text-[var(--error)]"
            >
              <AlertIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span className="font-mono break-words">
                {server.serverId}: {server.lastError}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {servers.length > 0 ? (
        <div data-testid="mcp-available-tools-section" className="space-y-1.5">
          <div className="font-medium text-[var(--muted-foreground)]">사용 가능한 MCP 도구</div>
          <div className="space-y-1.5">
            {servers.map((server) => (
              <ServerAvailableToolsGroup
                key={`avail-${server.serverId}`}
                server={server}
                highlighted={focusedServerId === server.serverId}
              />
            ))}
          </div>
        </div>
      ) : null}

      <McpCalledToolsSummary servers={servers} />
      <McpRecentCallsTrace liveCalls={liveCalls} />
    </div>
  );
}
