import type { ReactElement } from 'react';
import { MarkdownContent } from '../../common/MarkdownContent';
import type { DagRunMemberView, DagRunVerdictView } from '../../types/uiModels';
import type { NodeDeliverableFallback } from './nodeDeliverableFallback';

const VERDICT_OUTCOME_BADGE_CLASS: Readonly<Record<DagRunVerdictView['outcome'], string>> = {
  ACCEPTED: 'bg-[var(--success-soft)] text-[var(--success)]',
  REJECTED: 'bg-[var(--error-soft)] text-[var(--error)]',
  NEEDS_CHANGES: 'bg-[var(--warning-soft)] text-[var(--warning)]',
};

function VerdictDeliverableCard({
  verdict,
}: {
  readonly verdict: DagRunVerdictView;
}): ReactElement {
  const badgeClass = VERDICT_OUTCOME_BADGE_CLASS[verdict.outcome];
  const digestPreview = verdict.reviewedDiffDigestHex.trim().slice(0, 12);

  return (
    <article
      data-testid="dag-node-verdict-deliverable"
      className="rounded-xl border border-[var(--card-border)] bg-[var(--secondary)]/60 p-3.5 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badgeClass}`}
        >
          {verdict.outcome}
        </span>
        {digestPreview.length > 0 ? (
          <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
            diff {digestPreview}
          </span>
        ) : null}
      </div>
      {verdict.rationale.trim().length > 0 ? (
        <MarkdownContent text={verdict.rationale} size="compact" />
      ) : null}
    </article>
  );
}

function AuthoredMarkdownDeliverableCard({
  authorLabel,
  markdown,
  eventCount,
  latestSeq,
}: {
  readonly authorLabel: string;
  readonly markdown: string;
  readonly eventCount: number;
  readonly latestSeq: number | null;
}): ReactElement {
  return (
    <article
      data-testid="dag-node-markdown-deliverable"
      className="rounded-xl border border-[var(--card-border)] bg-[var(--secondary)]/45 p-3.5 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[var(--muted-foreground)]">
        <span className="font-semibold text-[var(--foreground)]">{authorLabel}</span>
        <span className="tabular-nums">
          {latestSeq !== null ? `#${String(latestSeq)}` : ''}
          {eventCount > 1 ? ` · ${String(eventCount)}건` : ''}
        </span>
      </div>
      <MarkdownContent text={markdown} size="compact" />
    </article>
  );
}

function TurnReceiptFallbackCard({
  turnsUsed,
  latestSnapshotId,
  workspaceMode,
}: {
  readonly turnsUsed: number;
  readonly latestSnapshotId: string | null;
  readonly workspaceMode: DagRunMemberView['workspaceMode'];
}): ReactElement {
  return (
    <article
      data-testid="dag-node-turn-receipt"
      className="rounded-xl border border-[var(--card-border)] bg-[var(--secondary)]/45 px-3.5 py-2.5 space-y-2 text-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-[var(--foreground)]">턴 실행 영수증</h3>
        <span className="rounded-full bg-[var(--card)] border border-[var(--card-border)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
          {workspaceMode}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
        <div>
          <dt className="text-[var(--muted-foreground)]">turnsUsed</dt>
          <dd className="font-mono font-medium text-[var(--foreground)] tabular-nums">
            {String(turnsUsed)}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[var(--muted-foreground)]">latestSnapshotId</dt>
          <dd className="truncate font-mono text-[var(--foreground)]">
            {latestSnapshotId ?? '—'}
          </dd>
        </div>
      </dl>
    </article>
  );
}

export function DagNodeDeliverableFallback({
  fallback,
}: {
  readonly fallback: NodeDeliverableFallback;
}): ReactElement {
  if (fallback.kind === 'verdict') {
    return <VerdictDeliverableCard verdict={fallback.verdict} />;
  }
  if (fallback.kind === 'events') {
    return (
      <AuthoredMarkdownDeliverableCard
        authorLabel={fallback.authorLabel}
        markdown={fallback.markdown}
        eventCount={fallback.eventCount}
        latestSeq={fallback.latestSeq}
      />
    );
  }
  return (
    <TurnReceiptFallbackCard
      turnsUsed={fallback.turnsUsed}
      latestSnapshotId={fallback.latestSnapshotId}
      workspaceMode={fallback.workspaceMode}
    />
  );
}
