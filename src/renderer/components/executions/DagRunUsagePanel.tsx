import { useEffect, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { DagRunUsage } from '../../api/dagRunUsage';
import type { GatewayClient } from '../../api/gatewayClient';
import type { DagRun } from '../../api/types';

type UsageClient = Partial<Pick<GatewayClient, 'getDagRunUsage'>>;

interface DagRunUsagePanelProps {
  readonly client: UsageClient;
  readonly run: DagRun;
  readonly online: boolean;
}

export function DagRunUsagePanel({ client, run, online }: DagRunUsagePanelProps): ReactElement | null {
  const { t, i18n } = useTranslation();
  const [usage, setUsage] = useState<DagRunUsage | null>(null);
  const [failed, setFailed] = useState(false);
  const [request, setRequest] = useState(0);

  useEffect(() => {
    if (client.getDagRunUsage === undefined) return;
    if (!online) return;
    const controller = new AbortController();
    const { signal } = controller;
    void client
      .getDagRunUsage(run.workspaceId, run.dagRunId, signal)
      .then((value) => {
        if (signal.aborted) return;
        setUsage(value);
        setFailed(false);
      })
      .catch(() => {
        if (!signal.aborted) {
          setFailed(true);
        }
      });
    return () => controller.abort();
  }, [client, online, request, run.dagRunId, run.workspaceId]);

  if (client.getDagRunUsage === undefined) return null;
  const format = (value: number): string => new Intl.NumberFormat(i18n.language).format(value);
  const current = usage?.currentContextUsage;

  return (
    <section
      aria-label={t('executions.runUsage.title')}
      data-testid="dag-run-usage"
      className="border-b border-[var(--card-border)] bg-[var(--secondary)] px-5 py-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-[var(--foreground)]">
          {t('executions.runUsage.title')}
        </h2>
        {failed ? (
          <button
            type="button"
            className="rounded-lg border border-[var(--card-border)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--card)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
            onClick={() => setRequest((value) => value + 1)}
          >
            {t('executions.runUsage.retry')}
          </button>
        ) : null}
      </div>
      {!online ? (
        <p role="status" className="mt-2 text-xs text-[var(--muted-foreground)]">
          {t('executions.runUsage.offline')}
        </p>
      ) : failed ? (
        <p role="alert" className="mt-2 text-xs text-[var(--error)]">
          {t('executions.runUsage.error')}
        </p>
      ) : usage === null ? (
        <p role="status" className="mt-2 text-xs text-[var(--muted-foreground)]">
          {t('executions.runUsage.loading')}
        </p>
      ) : (
        <>
          <p className="mt-2 text-xs text-[var(--muted-foreground)]">
            {t('executions.runUsage.coverage', {
              captured: format(usage.usageReceiptCount),
              total: format(usage.snapshotCount),
              scanned: format(usage.scannedSnapshotCount),
            })}
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-4">
            <UsageValue
              label={t('executions.runUsage.input')}
              value={usage.totals.inputTokens.total}
              format={format}
            />
            <UsageValue
              label={t('executions.runUsage.cachedInput')}
              value={usage.totals.cachedInputTokens.total}
              format={format}
            />
            <UsageValue
              label={t('executions.runUsage.output')}
              value={usage.totals.outputTokens.total}
              format={format}
            />
            {current !== null && current !== undefined ? (
              <UsageValue
                label={t('executions.runUsage.context')}
                value={current.lastTotalTokens}
                format={format}
                suffix={t('executions.runUsage.contextWindow', {
                  window: format(current.modelContextWindow),
                })}
              />
            ) : (
              <UsageValue
                label={t('executions.runUsage.context')}
                value={null}
                format={format}
              />
            )}
          </dl>
          {usage.unavailableSnapshotCount > 0 ||
          usage.scannedSnapshotCount < usage.snapshotCount ||
          usage.usageReceiptCount < usage.scannedSnapshotCount ? (
            <p className="mt-3 text-xs text-[var(--muted-foreground)]">
              {t('executions.runUsage.partial')}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}

function UsageValue(props: {
  readonly label: string;
  readonly value: number | null;
  readonly format: (value: number) => string;
  readonly suffix?: string | undefined;
}): ReactElement {
  return (
    <div className="min-w-0">
      <dt className="text-[var(--muted-foreground)]">{props.label}</dt>
      <dd className="mt-0.5 font-mono tabular-nums text-[var(--foreground)]">
        {props.value === null ? '—' : props.format(props.value)}
        {props.suffix === undefined ? '' : ` / ${props.suffix}`}
      </dd>
    </div>
  );
}
