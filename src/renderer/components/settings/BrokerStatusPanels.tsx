import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  BrokerNodeStatus,
  BrokerSettingsResponse,
  DaemonLogsResponse,
} from '../../api/types';
import { TW_CARD } from '../../styles/twTokens';
import { SettingsStatusBadge } from './SettingsStatusBadge';
import { collectBrokerLogLines } from './brokerSettingsModel';

function ProbeTime({ probedAtMs }: { readonly probedAtMs: number }): ReactElement {
  const { t } = useTranslation();
  if (!Number.isFinite(probedAtMs) || probedAtMs <= 0) {
    return <span>{t('admin.settings.notProbed')}</span>;
  }
  return (
    <span className="font-mono tabular-nums">
      {`${new Date(probedAtMs).toISOString().replace('T', ' ').slice(0, 19)} UTC`}
    </span>
  );
}

function BrokerNodeStatusRow({ node }: { readonly node: BrokerNodeStatus }): ReactElement {
  return (
    <div
      data-testid={`broker-node-status-${node.nodeId}`}
      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 font-mono text-xs"
    >
      <div className="min-w-0">
        <div className="font-semibold text-[var(--foreground)]">{node.nodeId}</div>
        <div className="break-all text-[11px] text-[var(--muted-foreground)]">
          {node.brokerAddress} · {node.operationsAddress}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <SettingsStatusBadge
          ok={node.brokerReachable}
          label="Broker TCP"
          testId={`broker-node-${node.nodeId}-broker-tcp`}
        />
        <SettingsStatusBadge
          ok={node.operationsReachable}
          label="Operations TCP"
          testId={`broker-node-${node.nodeId}-operations-tcp`}
        />
        <SettingsStatusBadge
          ok={node.healthOk}
          label="health"
          testId={`broker-node-${node.nodeId}-health`}
        />
      </div>
    </div>
  );
}

export function BrokerHeaderBadges({
  broker,
}: {
  readonly broker: BrokerSettingsResponse | null | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (broker === null || broker === undefined) return null;
  const totalNodes = broker.mode === 'cluster' ? Math.max(broker.nodes.length, 3) : 1;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span
        data-testid="broker-consensus-pill"
        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--card-border)] bg-[var(--background)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums"
      >
        {`Quorum ${String(broker.quorumSize)}/${String(totalNodes)} · Epoch #${String(broker.fencingEpoch)}`}
      </span>
      <SettingsStatusBadge
        ok={broker.healthy}
        label={broker.healthy ? t('admin.settings.healthy') : t('admin.settings.unhealthy')}
        testId="broker-overall-health"
      />
      <span data-testid="broker-probed-at" className="text-[11px] text-[var(--muted-foreground)]">
        {t('admin.settings.lastProbed')} <ProbeTime probedAtMs={broker.probedAtMs} />
      </span>
    </div>
  );
}

export function BrokerProbedNodesPanel({
  broker,
}: {
  readonly broker: BrokerSettingsResponse | null | undefined;
}): ReactElement {
  const { t } = useTranslation();
  if (broker === null || broker === undefined) {
    return (
      <div className="text-[11px] text-[var(--muted-foreground)]">
        {t('admin.settings.brokerNotLoaded')}
      </div>
    );
  }
  return (
    <div
      data-testid="broker-node-statuses"
      className="divide-y divide-[var(--card-border)] rounded-xl border border-[var(--card-border)]"
    >
      {broker.nodes.length === 0 ? (
        <div className="p-4 text-center text-xs text-[var(--muted-foreground)]">
          {t('admin.settings.noProbedNodes')}
        </div>
      ) : (
        broker.nodes.map((node) => <BrokerNodeStatusRow key={node.nodeId} node={node} />)
      )}
    </div>
  );
}

export function BrokerLogCard({
  broker,
  daemonLogs,
}: {
  readonly broker: BrokerSettingsResponse | null | undefined;
  readonly daemonLogs: DaemonLogsResponse | null;
}): ReactElement {
  const { t } = useTranslation();
  const brokerLogLines = collectBrokerLogLines(daemonLogs);
  const probeDetail =
    broker?.lastProbeDetail !== undefined && broker.lastProbeDetail.length > 0
      ? broker.lastProbeDetail
      : t('admin.settings.noProbeRecord');

  return (
    <section data-testid="broker-log-card" className={`${TW_CARD} overflow-hidden`}>
      <div className="flex items-center justify-between border-b border-[var(--card-border)] bg-[var(--sidebar)] px-4 py-2.5 text-xs">
        <span className="font-semibold text-[var(--foreground)]">
          {t('admin.settings.brokerLogTitle')}
        </span>
        <span className="text-[var(--muted-foreground)]">
          {t('admin.settings.brokerLogCount', { n: brokerLogLines.length })}
        </span>
      </div>
      <pre className="codex-scroll max-h-96 overflow-y-auto whitespace-pre-wrap break-words bg-[var(--background)] p-4 font-mono text-[11px] leading-relaxed text-[var(--foreground)]">
        {`Probe: ${probeDetail}`}
        {brokerLogLines.length > 0 ? `\n\n${brokerLogLines.join('\n')}` : ''}
      </pre>
    </section>
  );
}
