import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_FOCUS_RING } from '../../styles/twTokens';
import { shortDigest } from './workbenchModel';
import type {
  WorkbenchHandoffItem,
  WorkbenchInspectorTab,
  WorkbenchNodeModel,
} from './workbenchTypes';

function HandoffActions({
  handoff,
  onSelectNode,
  onJumpToEdgePrompt,
}: {
  readonly handoff: WorkbenchHandoffItem;
  readonly onSelectNode: (nodeId: string, preferredTab?: WorkbenchInspectorTab) => void;
  readonly onJumpToEdgePrompt: (targetNodeId: string, seq: number, isFeedback: boolean) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const { toNodeId, seq, kind, toHandle } = handoff;
  if (toNodeId === null) return null;

  return (
    <div className="flex shrink-0 items-center gap-2">
      {seq !== null ? (
        <button
          type="button"
          onClick={() => { onJumpToEdgePrompt(toNodeId, seq, kind === 'feedback'); }}
          className={`rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)] ${TW_FOCUS_RING}`}
        >
          {t('dag.workbench.handoffViewPrompt')}
        </button>
      ) : null}
      <button
        type="button"
        onClick={() => { onSelectNode(toNodeId, 'deliverable'); }}
        className={`rounded-lg bg-[var(--primary)] px-2.5 py-1.5 text-xs font-medium text-[var(--primary-foreground)] transition-opacity hover:opacity-90 ${TW_FOCUS_RING}`}
      >
        {t('dag.workbench.handoffJumpTarget', { handle: toHandle })}
      </button>
    </div>
  );
}

function HandoffRow({
  nodeHandle,
  handoff,
  onSelectNode,
  onJumpToEdgePrompt,
}: {
  readonly nodeHandle: string;
  readonly handoff: WorkbenchHandoffItem;
  readonly onSelectNode: (nodeId: string, preferredTab?: WorkbenchInspectorTab) => void;
  readonly onJumpToEdgePrompt: (targetNodeId: string, seq: number, isFeedback: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  const isSettle = handoff.kind === 'settle';
  const pillText =
    handoff.seq !== null
      ? t('dag.workbench.promptEventLabel', { seq: handoff.seq, round: handoff.roundOrdinal })
      : t('dag.workbench.handoffSyncLabel', { round: handoff.roundOrdinal });
  const targetLabel = isSettle
    ? t('dag.workbench.handoffSettleTarget', { state: handoff.toHandle })
    : handoff.toHandle;
  const summaryText =
    handoff.summary.length > 0
      ? handoff.summary
      : isSettle
        ? t('dag.workbench.handoffSettleSummary')
        : '';

  return (
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-4">
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-md border border-[var(--card-border)] bg-[var(--card)] px-2 py-0.5 font-mono font-semibold text-[var(--foreground)]">
            {pillText}
          </span>
          <span
            className={`font-semibold ${
              handoff.kind === 'feedback' ? 'text-[var(--warning)]' : 'text-[var(--foreground)]'
            }`}
          >
            {nodeHandle} → {targetLabel}
          </span>
          {handoff.sha256 !== null ? (
            <span className="font-mono tabular-nums text-[var(--muted-foreground)]">
              SHA: {shortDigest(handoff.sha256, 16)}
            </span>
          ) : null}
        </div>
        {summaryText.length > 0 ? (
          <p className="text-xs leading-relaxed text-[var(--foreground)]">{summaryText}</p>
        ) : null}
      </div>

      <HandoffActions
        handoff={handoff}
        onSelectNode={onSelectNode}
        onJumpToEdgePrompt={onJumpToEdgePrompt}
      />
    </div>
  );
}

export function DagWorkbenchHandoffTab({
  node,
  onSelectNode,
  onJumpToEdgePrompt,
}: {
  readonly node: WorkbenchNodeModel;
  readonly onSelectNode: (nodeId: string, preferredTab?: WorkbenchInspectorTab) => void;
  readonly onJumpToEdgePrompt: (targetNodeId: string, seq: number, isFeedback: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();

  if (node.outgoingHandoffs.length === 0) {
    return (
      <p className="rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-4 text-xs text-[var(--muted-foreground)]">
        {t('dag.workbench.handoffEmpty')}
      </p>
    );
  }

  return (
    <div data-testid="workbench-handoff-list" className="space-y-3">
      {node.outgoingHandoffs.map((handoff) => (
        <HandoffRow
          key={handoff.id}
          nodeHandle={node.handle}
          handoff={handoff}
          onSelectNode={onSelectNode}
          onJumpToEdgePrompt={onJumpToEdgePrompt}
        />
      ))}
    </div>
  );
}
