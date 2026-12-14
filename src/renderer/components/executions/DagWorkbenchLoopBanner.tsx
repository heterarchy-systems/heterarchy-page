import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_FOCUS_RING } from '../../styles/twTokens';
import type { WorkbenchEdgeModel, WorkbenchModel } from './workbenchTypes';

export function WorkbenchEdgePill({
  edge,
  isSelected,
  dimmed,
  onSelectEdge,
}: {
  readonly edge: WorkbenchEdgeModel;
  readonly isSelected: boolean;
  readonly dimmed: boolean;
  readonly onSelectEdge: (edge: WorkbenchEdgeModel) => void;
}): ReactElement {
  const { t } = useTranslation();
  const opacityCls = dimmed ? 'opacity-35' : 'opacity-100';

  if (edge.seq === null) {
    return (
      <span
        className={`inline-flex items-center rounded-full border border-[var(--card-border)] bg-[var(--secondary)] px-2 py-0.5 text-xs text-[var(--muted-foreground)] ${opacityCls}`}
      >
        {t('dag.workbench.edgeSync')}
      </span>
    );
  }

  const label =
    edge.kind === 'feedback'
      ? t('dag.workbench.edgeFeedback', { seq: edge.seq })
      : t('dag.workbench.edgeHandoff', { seq: edge.seq });

  const toneCls = isSelected
    ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)]'
    : edge.kind === 'feedback'
      ? 'border-[var(--warning)] bg-[var(--card)] text-[var(--warning)] hover:bg-[var(--secondary)]'
      : 'border-[var(--card-border)] bg-[var(--card)] text-[var(--foreground)] hover:border-[var(--primary)]';

  return (
    <button
      type="button"
      data-testid={`dag-edge-seq-pill-${String(edge.seq)}`}
      onClick={() => { onSelectEdge(edge); }}
      className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-xs font-medium transition-colors ${TW_FOCUS_RING} ${toneCls} ${opacityCls}`}
    >
      {label}
    </button>
  );
}

function RoundSwitcherTabs({
  rounds,
  activeRound,
  onSelectRound,
}: {
  readonly rounds: WorkbenchModel['rounds'];
  readonly activeRound: number;
  readonly onSelectRound: (roundOrdinal: number) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (rounds.length === 0) return null;
  const activeCls = 'bg-[var(--primary)] text-[var(--primary-foreground)]';
  const idleCls = 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]';

  return (
    <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--card-border)] bg-[var(--background)] p-0.5">
      <button
        type="button"
        onClick={() => { onSelectRound(0); }}
        className={`rounded-md px-2 py-0.5 font-medium transition-colors ${TW_FOCUS_RING} ${
          activeRound === 0 ? activeCls : idleCls
        }`}
      >
        {t('dag.workbench.roundAll')}
      </button>
      {rounds.map((round) => (
        <button
          key={round.roundOrdinal}
          type="button"
          data-testid={`dag-loop-round-tab-${String(round.roundOrdinal)}`}
          onClick={() => { onSelectRound(round.roundOrdinal); }}
          className={`rounded-md px-2 py-0.5 font-medium transition-colors ${TW_FOCUS_RING} ${
            activeRound === round.roundOrdinal ? activeCls : idleCls
          }`}
        >
          {t('dag.hybrid.roundTabLabel', { round: round.roundOrdinal })}
        </button>
      ))}
    </div>
  );
}

export function ConvergenceLoopBanner({
  model,
  activeRound,
  selectedEdgeSeq,
  feedbackEdges,
  onSelectRound,
  onSelectEdge,
  onOpenDecisionInbox,
}: {
  readonly model: WorkbenchModel;
  readonly activeRound: number;
  readonly selectedEdgeSeq: number | null;
  readonly feedbackEdges: readonly WorkbenchEdgeModel[];
  readonly onSelectRound: (roundOrdinal: number) => void;
  readonly onSelectEdge: (edge: WorkbenchEdgeModel) => void;
  readonly onOpenDecisionInbox?: ((dagRunId: string) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();

  return (
    <div
      data-testid="dag-bounded-convergence-loop-container"
      className="mb-3 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-dashed border-[var(--warning)] bg-[var(--card)] px-3.5 py-2.5 text-xs"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-[var(--foreground)]">
          {t('dag.workbench.loopDetected')}
        </span>
        {model.loopSpec !== null ? (
          <span className="font-mono tabular-nums text-[var(--muted-foreground)]">
            (max {model.loopSpec.maxRounds})
          </span>
        ) : null}
        {feedbackEdges.map((edge) => (
          <WorkbenchEdgePill
            key={edge.id}
            edge={edge}
            isSelected={selectedEdgeSeq !== null && edge.seq === selectedEdgeSeq}
            dimmed={activeRound !== 0 && edge.roundOrdinal !== activeRound}
            onSelectEdge={onSelectEdge}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <RoundSwitcherTabs
          rounds={model.rounds}
          activeRound={activeRound}
          onSelectRound={onSelectRound}
        />
        {model.isEscalated && onOpenDecisionInbox !== undefined ? (
          <button
            type="button"
            data-testid="dag-loop-jump-decision-inbox-btn"
            onClick={() => { onOpenDecisionInbox(model.runId); }}
            className={`rounded-lg bg-[var(--warning)] px-2.5 py-1 text-xs font-semibold text-[var(--background)] transition-opacity hover:opacity-90 ${TW_FOCUS_RING}`}
          >
            {t('dag.hybrid.jumpDecisionInbox')}
          </button>
        ) : null}
      </div>
    </div>
  );
}
