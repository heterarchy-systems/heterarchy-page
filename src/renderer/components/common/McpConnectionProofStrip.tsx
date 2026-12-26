import { useMemo, useState, type ReactElement } from 'react';
import type {
  McpLiveCallEntry,
  MountedMcpReceiptItem,
  RunMcpExecutionReceipt,
} from '../../api/types/mcpReceipt';
import {
  parseMcpProofFromStreamText,
  reconcileMcpProofState,
  type McpServerProofStatus,
  type ParsedMcpProofState,
  type ReconciledMcpServerProof,
} from '../../lib/mcpReceiptStreamParser';
import { TW_FOCUS_RING } from '../../styles/twTokens';
import {
  AlertIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ShieldIcon,
} from '../icons/MonolineIcons';
import { McpProofDetailPanel } from './McpProofDetailPanel';

export interface McpConnectionProofStripProps {
  readonly mountedServers?: readonly MountedMcpReceiptItem[] | undefined;
  readonly receipt?: RunMcpExecutionReceipt | null | undefined;
  readonly liveCalls?: readonly McpLiveCallEntry[] | undefined;
  readonly streamText?: string | null | undefined;
  readonly compact?: boolean | undefined;
  readonly className?: string | undefined;
}

const STATUS_STYLE: Readonly<
  Record<
    McpServerProofStatus,
    { readonly pillClass: string; readonly dotClass: string; readonly label: string }
  >
> = {
  connected: {
    pillClass: 'border-[var(--success)]/30 bg-[var(--success-soft)] text-[var(--success)]',
    dotClass: 'bg-[var(--success)]',
    label: '연결 검증됨',
  },
  unverified: {
    pillClass: 'border-[var(--warning)]/30 bg-[var(--warning-soft)] text-[var(--warning)]',
    dotClass: 'bg-[var(--warning)]',
    label: '직접/미검증',
  },
  error: {
    pillClass: 'border-[var(--error)]/30 bg-[var(--error-soft)] text-[var(--error)]',
    dotClass: 'bg-[var(--error)]',
    label: '오류',
  },
};

function formatTransportShort(transport: string): string {
  const lower = transport.toLowerCase();
  if (lower.includes('http')) return 'http';
  if (lower.includes('stdio')) return 'stdio';
  return transport;
}

function formatCallSummary(server: ReconciledMcpServerProof): string | null {
  const total = server.toolCallsOk + server.toolCallsFailed;
  if (total === 0) return null;
  if (server.toolCallsFailed === 0) {
    return `호출 ${String(server.toolCallsOk)}건 성공`;
  }
  return `성공 ${String(server.toolCallsOk)} · 실패 ${String(server.toolCallsFailed)}`;
}

function resolveCombinedProof(props: McpConnectionProofStripProps): ParsedMcpProofState {
  const hasStructured =
    (props.mountedServers !== undefined && props.mountedServers.length > 0) ||
    (props.receipt !== undefined && props.receipt !== null) ||
    (props.liveCalls !== undefined && props.liveCalls.length > 0);
  if (hasStructured) {
    return reconcileMcpProofState({
      mountedServers: props.mountedServers,
      receipt: props.receipt,
      liveCalls: props.liveCalls,
    });
  }
  return parseMcpProofFromStreamText(props.streamText);
}

function resolveToolsCountLabel(server: ReconciledMcpServerProof): string | null {
  if (server.toolsCount !== null) {
    return `${String(server.toolsCount)} tools`;
  }
  if (server.availableTools.length > 0) {
    return `${String(server.availableTools.length)} tools`;
  }
  return null;
}

function buildServerPillTitle(
  server: ReconciledMcpServerProof,
  statusLabel: string,
  accessLabel: string,
  toolsText: string | null,
  callText: string | null,
): string {
  const parts = [
    `${server.serverId} (${statusLabel})`,
    `transport=${server.transport}`,
    `mode=${accessLabel}`,
    server.bridged ? 'bridged' : 'direct',
    server.initialized ? 'initialized' : 'uninitialized',
  ];
  if (toolsText !== null) parts.push(toolsText);
  if (callText !== null) parts.push(callText);
  if (server.lastError !== null) parts.push(`error=${server.lastError}`);
  parts.push('클릭하여 사용 가능 도구 보기');
  return parts.join(' · ');
}

function ServerPillStatusIcon({
  status,
  dotClass,
}: {
  readonly status: McpServerProofStatus;
  readonly dotClass: string;
}): ReactElement {
  if (status === 'connected') {
    return <CheckIcon className="w-3 h-3 shrink-0" />;
  }
  if (status === 'error') {
    return <AlertIcon className="w-3 h-3 shrink-0" />;
  }
  return <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} aria-hidden="true" />;
}

function McpServerProofPill({
  server,
  expanded,
  focused,
  onSelect,
}: {
  readonly server: ReconciledMcpServerProof;
  readonly expanded: boolean;
  readonly focused: boolean;
  readonly onSelect: (serverId: string) => void;
}): ReactElement {
  const style = STATUS_STYLE[server.proofStatus];
  const accessLabel = server.readOnlyTools ? 'READ' : 'RW';
  const callText = formatCallSummary(server);
  const toolsText = resolveToolsCountLabel(server);
  const title = buildServerPillTitle(server, style.label, accessLabel, toolsText, callText);
  const focusRingClass = expanded && focused ? 'ring-1 ring-[var(--link)]/50' : '';

  return (
    <button
      type="button"
      data-testid={`mcp-proof-server-${server.serverId}`}
      data-mcp-status={server.proofStatus}
      aria-expanded={expanded && focused}
      title={title}
      onClick={() => {
        onSelect(server.serverId);
      }}
      className={`inline-flex flex-wrap items-center gap-1.5 px-2 py-0.5 rounded-lg border font-mono text-[11px] leading-tight cursor-pointer transition-opacity duration-150 hover:opacity-90 ${style.pillClass} ${focusRingClass} ${TW_FOCUS_RING}`}
    >
      <ServerPillStatusIcon status={server.proofStatus} dotClass={style.dotClass} />
      <span className="font-semibold">{server.serverId}</span>
      <span className="opacity-80">{formatTransportShort(server.transport)}</span>
      <span className="px-1 rounded-lg bg-[var(--background)]/70 font-semibold">{accessLabel}</span>
      {toolsText !== null ? <span className="tabular-nums opacity-85">{toolsText}</span> : null}
      {callText !== null ? <span className="tabular-nums font-sans font-medium">{callText}</span> : null}
    </button>
  );
}

function McpDetailsToggleButton({
  expanded,
  totalAvailableTools,
  errorCount,
  onToggle,
}: {
  readonly expanded: boolean;
  readonly totalAvailableTools: number;
  readonly errorCount: number;
  readonly onToggle: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      data-testid="mcp-proof-details-toggle"
      aria-expanded={expanded}
      onClick={onToggle}
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg text-[11px] font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
    >
      {expanded ? (
        <ChevronDownIcon className="w-3 h-3" />
      ) : (
        <ChevronRightIcon className="w-3 h-3" />
      )}
      <span>{expanded ? '접기' : '사용 가능 도구'}</span>
      {!expanded && totalAvailableTools > 0 ? (
        <span className="font-mono tabular-nums opacity-80">{String(totalAvailableTools)}</span>
      ) : null}
      {errorCount > 0 ? (
        <span
          data-testid="mcp-proof-error-count"
          className="px-1.5 py-0.5 rounded-full bg-[var(--error-soft)] font-mono text-[11px] font-semibold tabular-nums text-[var(--error)]"
        >
          오류 {String(errorCount)}건
        </span>
      ) : null}
    </button>
  );
}

function CollapsedErrorHints({
  errorServers,
}: {
  readonly errorServers: readonly ReconciledMcpServerProof[];
}): ReactElement | null {
  if (errorServers.length === 0) return null;
  return (
    <div
      data-testid="mcp-proof-inline-errors"
      role="alert"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--error)]"
    >
      {errorServers.map((server) => (
        <span
          key={`inline-err-${server.serverId}`}
          className="inline-flex items-center gap-1 min-w-0 max-w-full font-mono"
        >
          <AlertIcon className="w-3 h-3 shrink-0" />
          <span className="truncate max-w-lg">
            {server.serverId}: {server.lastError ?? '도구 호출 실패'}
          </span>
        </span>
      ))}
    </div>
  );
}

/**
 * Shared verified MCP connection & tool-call proof strip.
 * Renders interactive per-server proof badges, inline error hints, and expandable per-server available tools.
 */
export function McpConnectionProofStrip(props: McpConnectionProofStripProps): ReactElement | null {
  const [expanded, setExpanded] = useState(false);
  const [focusedServerId, setFocusedServerId] = useState<string | null>(null);
  const proof = useMemo(
    () =>
      resolveCombinedProof({
        mountedServers: props.mountedServers,
        receipt: props.receipt,
        liveCalls: props.liveCalls,
        streamText: props.streamText,
      }),
    [props.mountedServers, props.receipt, props.liveCalls, props.streamText],
  );

  if (!proof.hasAnyEvidence) {
    return null;
  }

  const errorServers = proof.servers.filter((server) => server.proofStatus === 'error');
  const totalAvailableTools = proof.servers.reduce(
    (sum, server) => sum + server.availableTools.length,
    0,
  );
  const compact = props.compact === true;
  const wrapperClass = compact
    ? 'space-y-1'
    : 'rounded-xl border border-[var(--card-border)] bg-[var(--secondary)]/30 px-3 py-2 space-y-1.5';

  const handleSelectServer = (serverId: string): void => {
    if (expanded && focusedServerId === serverId) {
      setExpanded(false);
      setFocusedServerId(null);
      return;
    }
    setExpanded(true);
    setFocusedServerId(serverId);
  };

  const handleToggleDetails = (): void => {
    setExpanded((prev) => {
      if (prev) setFocusedServerId(null);
      return !prev;
    });
  };

  return (
    <div
      data-testid="mcp-connection-proof-strip"
      className={`${wrapperClass} ${props.className ?? ''}`.trim()}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--muted-foreground)]">
          <ShieldIcon className="w-3 h-3 shrink-0" />
          <span>MCP</span>
        </span>
        {proof.servers.map((server) => (
          <McpServerProofPill
            key={server.serverId}
            server={server}
            expanded={expanded}
            focused={focusedServerId === server.serverId}
            onSelect={handleSelectServer}
          />
        ))}
        <McpDetailsToggleButton
          expanded={expanded}
          totalAvailableTools={totalAvailableTools}
          errorCount={errorServers.length}
          onToggle={handleToggleDetails}
        />
      </div>

      {!expanded ? <CollapsedErrorHints errorServers={errorServers} /> : null}

      {expanded ? (
        <McpProofDetailPanel
          servers={proof.servers}
          liveCalls={proof.liveCalls}
          focusedServerId={focusedServerId}
        />
      ) : null}
    </div>
  );
}
