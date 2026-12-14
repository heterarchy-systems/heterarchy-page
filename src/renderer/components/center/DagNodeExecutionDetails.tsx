import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { CliExecutionUsageReceipt } from '../../api/types';
import type { DagNodeView } from '../types/uiModels';
import { DagUsageReceiptBadge } from './dag-studio/DagUsageReceiptBadge';
import type { EffectiveDagNodeStatus } from './DagStudioStageGraph';
import { DagNodeWaitingContext } from './DagNodeWaitingContext';

interface DagNodeExecutionDetailsProps {
  readonly selectedNode: DagNodeView;
  readonly selectedStatus: EffectiveDagNodeStatus;
  readonly modelSubtitle: string | null;
  readonly nodeTitleById: ReadonlyMap<string, string>;
  readonly usageReceipt?: CliExecutionUsageReceipt | null | undefined;
}

function formatObservedTimestamp(value: number | null | undefined): ReactElement | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null;
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return null;
  }
  return <time dateTime={date.toISOString()}>{date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time>;
}

export function DagNodeExecutionDetails({
  selectedNode,
  selectedStatus,
  modelSubtitle,
  nodeTitleById,
  usageReceipt,
}: DagNodeExecutionDetailsProps): ReactElement {
  const { t } = useTranslation();
  const createdAt = formatObservedTimestamp(selectedNode.createdAtMs);
  const updatedAt = formatObservedTimestamp(selectedNode.updatedAtMs);
  const resolvedUsage = usageReceipt ?? selectedNode.usageReceipt ?? null;

  return (
    <aside
      aria-label={t('dag.nodeWorkspace.detailsAria')}
      data-testid="dag-node-execution-details"
      className="min-w-0 divide-y divide-[var(--border)]/60 text-xs"
    >
      <section className="pb-3.5 space-y-1">
        <h3 className="text-[11px] font-semibold text-[var(--muted-foreground)]">
          {t('dag.nodeWorkspace.objective')}
        </h3>
        <p className="break-words text-xs leading-relaxed text-[var(--foreground)]">
          {selectedNode.objective}
        </p>
      </section>

      <DagNodeWaitingContext
        node={selectedNode}
        status={selectedStatus}
        nodeTitleById={nodeTitleById}
      />

      <section className="py-3.5 space-y-1.5">
        <h3 className="text-[11px] font-semibold text-[var(--muted-foreground)]">
          {t('dag.nodeWorkspace.verification')}
        </h3>
        <p className="text-[11px] leading-relaxed text-[var(--foreground)] tabular-nums">
          {selectedNode.evidenceCount === null
            ? t('dag.nodeWorkspace.projected')
            : t('dag.nodeWorkspace.statusLine', {
                revision: selectedNode.revision,
                evidence: selectedNode.evidenceCount,
              })}
        </p>
        {modelSubtitle !== null ? (
          <p className="text-[11px] text-[var(--muted-foreground)]">
            {t('dag.nodeWorkspace.modelPrefix')} <span className="font-mono">{modelSubtitle}</span>
          </p>
        ) : null}
      </section>

      <section className="py-3.5 space-y-1.5">
        <h3 className="text-[11px] font-semibold text-[var(--muted-foreground)]">
          {t('dag.nodeWorkspace.timestamps')}
        </h3>
        {createdAt !== null ? (
          <p className="text-[11px] text-[var(--foreground)]">
            {t('dag.nodeWorkspace.createdAt')} {createdAt}
          </p>
        ) : null}
        {updatedAt !== null ? (
          <p className="text-[11px] text-[var(--foreground)]">
            {t('dag.nodeWorkspace.updatedAt')} {updatedAt}
          </p>
        ) : null}
        {createdAt === null && updatedAt === null ? (
          <p className="text-[11px] text-[var(--muted-foreground)]">
            {t('dag.nodeWorkspace.timestampsUnavailable')}
          </p>
        ) : null}
      </section>

      <section className="pt-3.5 space-y-1.5">
        <h3 className="text-[11px] font-semibold text-[var(--muted-foreground)]">
          {t('dag.nodeWorkspace.usage')}
        </h3>
        {resolvedUsage !== null ? (
          <DagUsageReceiptBadge
            nodeId={selectedNode.nodeId}
            usageReceipt={resolvedUsage}
            variant="detailed"
          />
        ) : (
          <p className="text-[11px] leading-relaxed text-[var(--muted-foreground)]">
            {t('dag.nodeWorkspace.usageNotReported')}
          </p>
        )}
      </section>
    </aside>
  );
}
