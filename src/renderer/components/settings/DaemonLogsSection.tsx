import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { DaemonLogFileSnapshot, DaemonLogsResponse } from '../../api/types';
import { TW_CARD, TW_FOCUS_RING } from '../../styles/twTokens';
import { DaemonStatusSummary } from '../center/DaemonStatusSummary';
import { SearchIcon } from '../icons/MonolineIcons';
import type { GatewayHealthTone } from '../rail/LeftIconRail';

type LogTabId = 'all' | 'gateway' | 'forge' | 'orchestration' | 'runner' | 'traces';

const LOG_TABS = [
  { id: 'all', labelKey: 'admin.settings.logTabs.all' },
  { id: 'gateway', labelKey: 'admin.settings.logTabs.gateway' },
  { id: 'forge', labelKey: 'admin.settings.logTabs.forge' },
  { id: 'orchestration', labelKey: 'admin.settings.logTabs.orchestration' },
  { id: 'runner', labelKey: 'admin.settings.logTabs.runner' },
  { id: 'traces', labelKey: 'admin.settings.logTabs.traces' },
] as const satisfies readonly { readonly id: LogTabId; readonly labelKey: string }[];

const SERVICE_PORTS: Readonly<Record<string, string>> = {
  gateway: '127.0.0.1:7979',
  forge: '127.0.0.1:8797',
  orchestration: '127.0.0.1:8798',
  runner: '127.0.0.1:8800',
};

const SERVICE_TITLES: Readonly<Record<string, string>> = {
  gateway: 'heterarchy-gateway',
  forge: 'heterarchy-forge',
  orchestration: 'heterarchy-orchestration',
  runner: 'heterarchy-runner',
};

function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KiB`;
  return `${(kb / 1024).toFixed(2)} MiB`;
}

function ServiceLogCard({
  snapshot,
  query,
}: {
  readonly snapshot: DaemonLogFileSnapshot;
  readonly query: string;
}): ReactElement {
  const { t } = useTranslation();
  const filteredLines =
    query.length === 0
      ? snapshot.lines
      : snapshot.lines.filter((line) => line.toLowerCase().includes(query));

  return (
    <div
      data-testid={`daemon-log-card-${snapshot.service}`}
      className={`${TW_CARD} overflow-hidden`}
    >
      <div className="flex items-center justify-between gap-3 border-b border-[var(--card-border)] bg-[var(--sidebar)] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={
              snapshot.available
                ? 'h-2 w-2 shrink-0 rounded-full bg-[var(--success)]'
                : 'h-2 w-2 shrink-0 rounded-full bg-[var(--error)]'
            }
            aria-hidden="true"
          />
          <span className="font-mono text-xs font-semibold text-[var(--foreground)]">
            {SERVICE_TITLES[snapshot.service] ?? snapshot.service}
          </span>
          <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
            {SERVICE_PORTS[snapshot.service] ?? 'loopback'}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2 text-[11px] text-[var(--muted-foreground)]">
          <span className="font-mono tabular-nums">{formatByteSize(snapshot.sizeBytes)}</span>
          <span>·</span>
          <span>{t('admin.settings.lineCount', { n: filteredLines.length })}</span>
        </div>
      </div>

      <div className="truncate border-b border-[var(--card-border)] bg-[var(--background)] px-4 py-1.5 font-mono text-[11px] text-[var(--muted-foreground)]">
        {snapshot.logPath}
      </div>

      <pre className="codex-scroll max-h-96 overflow-y-auto whitespace-pre-wrap break-words bg-[var(--background)] p-4 font-mono text-[11px] leading-relaxed text-[var(--foreground)]">
        {!snapshot.available
          ? t('admin.settings.logFileMissing')
          : filteredLines.length === 0
            ? t('admin.settings.noMatchingLines')
            : filteredLines.join('\n')}
      </pre>
    </div>
  );
}

function TracesPanel({
  daemonLogs,
}: {
  readonly daemonLogs: DaemonLogsResponse | null;
}): ReactElement {
  const { t } = useTranslation();
  const recentTraces = daemonLogs?.recentTraces ?? [];

  return (
    <div className={`${TW_CARD} overflow-hidden`}>
      <div className="flex items-center justify-between border-b border-[var(--card-border)] bg-[var(--sidebar)] px-4 py-2.5 text-xs">
        <span className="font-semibold text-[var(--foreground)]">
          {t('admin.settings.tracesTitle')}
        </span>
        <span className="text-[var(--muted-foreground)]">
          {t('admin.settings.traceCount', { n: recentTraces.length })}
        </span>
      </div>
      {recentTraces.length === 0 ? (
        <div className="p-6 text-center text-xs text-[var(--muted-foreground)]">
          {t('admin.settings.noTraces')}
        </div>
      ) : (
        <div className="codex-scroll max-h-96 divide-y divide-[var(--card-border)] overflow-y-auto">
          {recentTraces.map((trace) => (
            <div key={trace.traceId} className="space-y-1 px-4 py-2.5 font-mono text-xs">
              <div className="flex items-center justify-between">
                <span className="font-medium text-[var(--foreground)]">
                  trace {trace.traceId.slice(0, 12)} · HTTP {trace.bffHttpStatus}
                </span>
                <span className="text-[var(--muted-foreground)] tabular-nums">
                  {trace.elapsedMs.toFixed(1)} ms
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px] text-[var(--muted-foreground)]">
                {trace.events.map((ev, index) => (
                  <span
                    key={`${trace.traceId}-${String(index)}`}
                    className="rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5"
                  >
                    {ev.name} ({ev.status}
                    {ev.httpStatus !== null ? ` ${String(ev.httpStatus)}` : ''})
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export interface DaemonLogsSectionProps {
  readonly gatewayHealth: GatewayHealthTone;
  readonly gatewayUrl: string;
  readonly daemonLogs: DaemonLogsResponse | null;
  readonly isLoadingLogs: boolean;
  readonly logsError: string | null;
}

export function DaemonLogsSection({
  gatewayHealth,
  gatewayUrl,
  daemonLogs,
  isLoadingLogs,
  logsError,
}: DaemonLogsSectionProps): ReactElement {
  const { t } = useTranslation();
  const [selectedTab, setSelectedTab] = useState<LogTabId>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const services = daemonLogs?.services ?? [];
  const visibleServices =
    selectedTab === 'all' ? services : services.filter((s) => s.service === selectedTab);

  return (
    <div className="space-y-5">
      <DaemonStatusSummary
        gatewayHealth={gatewayHealth}
        gatewayUrl={gatewayUrl}
        logDirectory={daemonLogs?.logDirectory}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label={t('admin.settings.logFilterTabs')}
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-1"
        >
          {LOG_TABS.map((tab) => {
            const active = selectedTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSelectedTab(tab.id);
                }}
                className={`cursor-pointer rounded-lg px-3 py-1 text-xs transition-colors duration-150 ${TW_FOCUS_RING} ${
                  active
                    ? 'bg-[var(--card)] font-medium text-[var(--foreground)] shadow-xs'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                {t(tab.labelKey)}
              </button>
            );
          })}
        </div>

        <div className="relative w-64 max-w-full">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted-foreground)]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.target.value);
            }}
            placeholder={t('admin.settings.logFilterPlaceholder')}
            aria-label={t('admin.settings.logFilterAria')}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] py-1.5 pr-3 pl-8 text-xs text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none"
          />
        </div>
      </div>

      {logsError !== null ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-4 py-2.5 text-xs text-[var(--error)]"
        >
          {logsError}
        </div>
      ) : null}

      {selectedTab === 'traces' ? (
        <TracesPanel daemonLogs={daemonLogs} />
      ) : visibleServices.length === 0 ? (
        <div className={`${TW_CARD} p-8 text-center text-xs text-[var(--muted-foreground)]`}>
          {isLoadingLogs
            ? t('admin.settings.loadingLogs')
            : t('admin.settings.noLogs', { action: t('settings.refreshLogs') })}
        </div>
      ) : (
        <div className="space-y-4">
          {visibleServices.map((snapshot) => (
            <ServiceLogCard key={snapshot.service} snapshot={snapshot} query={normalizedQuery} />
          ))}
        </div>
      )}
    </div>
  );
}
