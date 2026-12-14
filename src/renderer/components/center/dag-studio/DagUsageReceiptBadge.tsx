import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { CliExecutionUsageReceipt } from '../../../api/types';

function formatCompactCount(count: number): string {
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(1)}M`;
  }
  if (count >= 1_000) {
    return `${(count / 1_000).toFixed(1)}k`;
  }
  return String(count);
}

function formatUsdCost(cost: number): string {
  if (cost >= 0.01) {
    return cost.toFixed(2);
  }
  return cost.toFixed(4);
}

export function DagUsageReceiptBadge({
  nodeId,
  usageReceipt,
  variant = 'compact',
}: {
  readonly nodeId: string;
  readonly usageReceipt: CliExecutionUsageReceipt | null | undefined;
  readonly variant?: 'compact' | 'detailed';
}): ReactElement | null {
  const { t } = useTranslation();
  if (usageReceipt === null || usageReceipt === undefined) {
    return null;
  }

  const hasTokens = usageReceipt.inputTokens !== null || usageReceipt.outputTokens !== null;
  const inLabel = usageReceipt.inputTokens !== null ? formatCompactCount(usageReceipt.inputTokens) : '-';
  const outLabel = usageReceipt.outputTokens !== null ? formatCompactCount(usageReceipt.outputTokens) : '-';

  if (variant === 'compact') {
    return (
      <div
        data-testid={`dag-usage-receipt-${nodeId}`}
        className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums"
      >
        {usageReceipt.observedModelId !== null ? (
          <span className="max-w-[10rem] truncate rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 text-[var(--foreground)]">
            {usageReceipt.observedModelId}
          </span>
        ) : null}
        {hasTokens ? (
          <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 text-[var(--muted-foreground)]">
            {inLabel}/{outLabel}
          </span>
        ) : null}
        {usageReceipt.toolCallCount > 0 ? (
          <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 text-[var(--muted-foreground)]">
            {t('dag.hybrid.usageToolCalls', { count: usageReceipt.toolCallCount })}
          </span>
        ) : null}
        {usageReceipt.totalCostUsd !== null ? (
          <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 text-[var(--muted-foreground)]">
            {t('dag.hybrid.usageCostUsd', { cost: formatUsdCost(usageReceipt.totalCostUsd) })}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <dl
      data-testid={`dag-usage-receipt-detail-${nodeId}`}
      className="grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-xl bg-[var(--sidebar)] px-3 py-2 font-mono text-[11px] tabular-nums"
    >
      {usageReceipt.observedModelId !== null ? (
        <div className="col-span-2 flex items-center justify-between gap-2">
          <dt className="text-[var(--muted-foreground)]">{t('dag.hybrid.usageObservedModel')}</dt>
          <dd className="truncate font-semibold text-[var(--foreground)]">
            {usageReceipt.observedModelId}
          </dd>
        </div>
      ) : null}
      {usageReceipt.inputTokens !== null ? (
        <div className="flex items-center justify-between gap-2">
          <dt className="text-[var(--muted-foreground)]">{t('dag.hybrid.usageTokensIn')}</dt>
          <dd className="text-[var(--foreground)]">{usageReceipt.inputTokens.toLocaleString()}</dd>
        </div>
      ) : null}
      {usageReceipt.cachedInputTokens !== null ? (
        <div className="flex items-center justify-between gap-2">
          <dt className="text-[var(--muted-foreground)]">{t('dag.hybrid.usageTokensCached')}</dt>
          <dd className="text-[var(--foreground)]">
            {usageReceipt.cachedInputTokens.toLocaleString()}
          </dd>
        </div>
      ) : null}
      {usageReceipt.outputTokens !== null ? (
        <div className="flex items-center justify-between gap-2">
          <dt className="text-[var(--muted-foreground)]">{t('dag.hybrid.usageTokensOut')}</dt>
          <dd className="text-[var(--foreground)]">{usageReceipt.outputTokens.toLocaleString()}</dd>
        </div>
      ) : null}
      {usageReceipt.reasoningTokens !== null ? (
        <div className="flex items-center justify-between gap-2">
          <dt className="text-[var(--muted-foreground)]">{t('dag.hybrid.usageTokensReasoning')}</dt>
          <dd className="text-[var(--foreground)]">
            {usageReceipt.reasoningTokens.toLocaleString()}
          </dd>
        </div>
      ) : null}
      <div className="flex items-center justify-between gap-2">
        <dt className="text-[var(--muted-foreground)]">{t('dag.hybrid.usageToolCallsLabel')}</dt>
        <dd className="text-[var(--foreground)]">{String(usageReceipt.toolCallCount)}</dd>
      </div>
      {usageReceipt.totalCostUsd !== null ? (
        <div className="flex items-center justify-between gap-2">
          <dt className="text-[var(--muted-foreground)]">USD</dt>
          <dd className="text-[var(--foreground)]">
            {t('dag.hybrid.usageCostUsd', { cost: formatUsdCost(usageReceipt.totalCostUsd) })}
          </dd>
        </div>
      ) : null}
    </dl>
  );
}
