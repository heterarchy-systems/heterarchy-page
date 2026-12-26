import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DagRunHistoryItem,
} from '../types/uiModels';
import { RunListGroup, RunListRow } from './RunList';
import { formatRunTimestamp } from './runListFormat';

export interface PlanDagTabProps {
  readonly dagHistory?: readonly DagRunHistoryItem[] | undefined;
  /** Currently opened DAG run (highlights its row). */
  readonly activeDagRunId?: string | null | undefined;
  /** Select + open this exact DAG run in the DAG Studio. */
  readonly onOpenDagRun?: ((dagRunId: string, goalId: string) => void) | undefined;
  /** Toggle favorite star on one DAG run item. */
  readonly onToggleFavoriteDagRun?: ((dagRunId: string) => void) | undefined;
  /** Rename one DAG run item. */
  readonly onRenameDagRun?: ((dagRunId: string, newTitle: string) => void) | undefined;
  /** Delete one DAG run item or clear the current DAG from the list. */
  readonly onDeleteDagRun?: ((dagRunId: string) => void) | undefined;
}

/** Tab 1: 1:N Conversation-to-DAG List in Right Sidebar (Active DAGs + Completed DAG History). */
export function PlanDagTab({
  dagHistory = [],
  activeDagRunId = null,
  onOpenDagRun,
  onToggleFavoriteDagRun,
  onRenameDagRun,
  onDeleteDagRun,
}: PlanDagTabProps): ReactElement {
  const { t } = useTranslation();
  const sortByFavorite = (runs: readonly DagRunHistoryItem[]): readonly DagRunHistoryItem[] =>
    [...runs].sort((a, b) => (a.favorite === true ? 0 : 1) - (b.favorite === true ? 0 : 1));

  const activeDags = sortByFavorite(dagHistory.filter((d) => d.state === 'ACTIVE'));
  const completedDags = sortByFavorite(dagHistory.filter((d) => d.state !== 'ACTIVE'));

  const openDag = (dag: DagRunHistoryItem): void => {
    onOpenDagRun?.(dag.dagRunId, dag.goalId);
  };

  const renderRows = (runs: readonly DagRunHistoryItem[]): ReactElement[] =>
    runs.map((dag) => (
      <RunListRow
        key={dag.dagRunId}
        testId={`dag-run-row-${dag.dagRunId}`}
        title={dag.title}
        timeLabel={formatRunTimestamp(dag.timestampMs) || dag.updatedAtLabel}
        status={
          dag.state === 'ACTIVE'
            ? 'active'
            : dag.state === 'ABORTED'
              ? 'failed'
              : 'completed'
        }
        selected={activeDagRunId === dag.dagRunId}
        favorite={dag.favorite}
        onOpen={() => {
          openDag(dag);
        }}
        onToggleFavorite={
          onToggleFavoriteDagRun !== undefined
            ? () => {
                onToggleFavoriteDagRun(dag.dagRunId);
              }
            : undefined
        }
        favoriteAriaLabel={t('dag.planTab.rowFavoriteAria', { title: dag.title })}
        onRename={
          onRenameDagRun !== undefined
            ? (newTitle) => {
                onRenameDagRun(dag.dagRunId, newTitle);
              }
            : undefined
        }
        renameAriaLabel={t('dag.planTab.rowRenameAria', { title: dag.title })}
        onDelete={
          onDeleteDagRun !== undefined
            ? () => {
                onDeleteDagRun(dag.dagRunId);
              }
            : undefined
        }
        deleteAriaLabel={t('dag.planTab.rowDeleteAria', { title: dag.title })}
      />
    ));

  return (
    <div className="p-3 space-y-4 overflow-y-auto codex-scroll" data-testid="dag-run-history-section">
      {activeDags.length > 0 ? (
        <RunListGroup heading={t('dag.planTab.groupActive')}>{renderRows(activeDags)}</RunListGroup>
      ) : null}
      {completedDags.length > 0 ? (
        <RunListGroup heading={t('dag.planTab.groupHistory')}>{renderRows(completedDags)}</RunListGroup>
      ) : null}
      {activeDags.length === 0 && completedDags.length === 0 ? (
        <div
          data-testid="dag-run-history-empty"
          className="mx-1 mt-2 space-y-1.5 rounded-2xl bg-[var(--sidebar)] px-4 py-5 text-center"
        >
          <p className="text-sm font-medium text-[var(--foreground)]">{t('dag.planTab.emptyTitle')}</p>
          <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">{t('dag.planTab.emptyBody')}</p>
        </div>
      ) : null}
    </div>
  );
}
