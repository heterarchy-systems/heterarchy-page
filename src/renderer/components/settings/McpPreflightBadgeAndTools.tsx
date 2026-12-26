import { useState, type ReactElement } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type {
  ConsoleMcpRegistryProbeStatus,
  McpServerPreflightItem,
} from '../../api/types';
import { TW_FOCUS_RING } from '../../styles/twTokens';
import {
  AlertIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
} from '../icons/MonolineIcons';

export interface McpPreflightBadgeAndToolsProps {
  readonly serverId: string;
  readonly preflight: McpServerPreflightItem | undefined;
  readonly loading?: boolean | undefined;
  readonly compact?: boolean | undefined;
}

function badgeClassForStatus(status: ConsoleMcpRegistryProbeStatus): string {
  if (status === 'ready') return 'bg-[var(--success-soft)] text-[var(--success)]';
  if (status === 'auth_pending' || status === 'not_synced') {
    return 'bg-[var(--warning-soft)] text-[var(--warning)]';
  }
  if (status === 'disabled') return 'bg-[var(--secondary)] text-[var(--muted-foreground)]';
  return 'bg-[var(--error-soft)] text-[var(--error)]';
}

function labelForPreflight(preflight: McpServerPreflightItem, t: TFunction): string {
  if (preflight.status === 'ready') {
    const count = preflight.toolsCount ?? preflight.toolNames.length;
    return count > 0
      ? t('mcpCatalog.preflightReadyTools', { count })
      : t('mcpCatalog.preflightReadyZeroTools');
  }
  if (preflight.status === 'auth_pending') return t('mcpCatalog.preflightAuthPending');
  if (preflight.status === 'not_synced') return t('mcpCatalog.preflightNotSynced');
  if (preflight.status === 'disabled') return t('mcpCatalog.preflightDisabled');
  return t('mcpCatalog.preflightErrorBadge');
}

function isErrorStatus(status: ConsoleMcpRegistryProbeStatus): boolean {
  return status === 'unavailable' || status === 'unverified';
}

function PreflightStatusLeadingIcon({
  status,
}: {
  readonly status: ConsoleMcpRegistryProbeStatus;
}): ReactElement | null {
  if (status === 'ready') return <CheckIcon className="size-3 shrink-0" />;
  if (isErrorStatus(status) || status === 'auth_pending') {
    return <AlertIcon className="size-3 shrink-0" />;
  }
  return null;
}

function PreflightStatusBadgeRow({
  serverId,
  preflight,
  toolsExpanded,
  onToggleTools,
}: {
  readonly serverId: string;
  readonly preflight: McpServerPreflightItem;
  readonly toolsExpanded: boolean;
  readonly onToggleTools: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const label = labelForPreflight(preflight, t);
  const badgeTone = badgeClassForStatus(preflight.status);
  const hasTools = preflight.toolNames.length > 0;
  const showZeroToolsChip = !hasTools && preflight.toolsCount === 0 && isErrorStatus(preflight.status);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {hasTools ? (
        <button
          type="button"
          data-testid={`mcp-preflight-badge-${serverId}`}
          data-state={preflight.status}
          aria-expanded={toolsExpanded}
          onClick={onToggleTools}
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums transition-opacity duration-150 hover:opacity-90 cursor-pointer ${badgeTone} ${TW_FOCUS_RING}`}
        >
          <PreflightStatusLeadingIcon status={preflight.status} />
          <span>{label}</span>
          {toolsExpanded ? <ChevronDownIcon className="size-3 shrink-0" /> : <ChevronRightIcon className="size-3 shrink-0" />}
        </button>
      ) : (
        <span
          data-testid={`mcp-preflight-badge-${serverId}`}
          data-state={preflight.status}
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${badgeTone}`}
        >
          <PreflightStatusLeadingIcon status={preflight.status} />
          <span>{label}</span>
        </span>
      )}
      {showZeroToolsChip ? (
        <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[var(--muted-foreground)]">
          0 tools
        </span>
      ) : null}
    </div>
  );
}

function PreflightDetailLine({
  serverId,
  status,
  detail,
}: {
  readonly serverId: string;
  readonly status: ConsoleMcpRegistryProbeStatus;
  readonly detail: string | null;
}): ReactElement | null {
  if (detail === null || detail.trim().length === 0) return null;
  const errorTone = isErrorStatus(status);
  const textClass = errorTone
    ? 'text-[var(--error)]'
    : status === 'auth_pending'
      ? 'text-[var(--warning)]'
      : 'text-[var(--muted-foreground)]';
  return (
    <p
      data-testid={`mcp-preflight-detail-${serverId}`}
      role={errorTone ? 'alert' : 'status'}
      className={`break-words font-mono text-[11px] ${textClass}`}
    >
      {detail}
    </p>
  );
}

function PreflightToolChipList({
  serverId,
  toolNames,
  compact,
}: {
  readonly serverId: string;
  readonly toolNames: readonly string[];
  readonly compact: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-testid={`mcp-preflight-tools-${serverId}`}
      className={`flex flex-wrap items-center gap-1 ${compact ? 'pt-0.5' : 'rounded-lg bg-[var(--sidebar)] p-2'}`}
    >
      <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
        {t('mcpCatalog.preflightToolsHeading', { count: toolNames.length })}
      </span>
      {toolNames.map((toolName) => (
        <span
          key={`${serverId}-${toolName}`}
          className="rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
        >
          {toolName}
        </span>
      ))}
    </div>
  );
}

export function McpPreflightBadgeAndTools({
  serverId,
  preflight,
  loading = false,
  compact = false,
}: McpPreflightBadgeAndToolsProps): ReactElement | null {
  const { t } = useTranslation();
  const [toolsExpanded, setToolsExpanded] = useState(false);

  if (loading && preflight === undefined) {
    return (
      <span
        data-testid={`mcp-preflight-badge-${serverId}`}
        data-state="checking"
        className="inline-flex items-center gap-1 rounded-full bg-[var(--secondary)] px-2 py-0.5 text-[11px] text-[var(--muted-foreground)]"
      >
        {t('mcpCatalog.preflightChecking')}
      </span>
    );
  }
  if (preflight === undefined) return null;

  return (
    <div className="space-y-1.5">
      <PreflightStatusBadgeRow
        serverId={serverId}
        preflight={preflight}
        toolsExpanded={toolsExpanded}
        onToggleTools={() => { setToolsExpanded((prev) => !prev); }}
      />
      <PreflightDetailLine serverId={serverId} status={preflight.status} detail={preflight.detail} />
      {toolsExpanded && preflight.toolNames.length > 0 ? (
        <PreflightToolChipList serverId={serverId} toolNames={preflight.toolNames} compact={compact} />
      ) : null}
    </div>
  );
}
