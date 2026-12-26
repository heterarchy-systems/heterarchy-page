import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { DagRun } from '../../api/types';
import { DagRunFolderTreeList, DagRunRecordRow, type DagRunRecordActions } from './DagRunFolderTreeList';
import type { OrganizationDagDirectory } from './dagRunFolderGrouping';
import { RecordConfirmDialog } from '../sidebar/recordFolders/RecordConfirmDialog';
import { RecordFolderSection, RecordUnfileDropZone } from '../sidebar/recordFolders/RecordFolderSection';
import { partitionRecordsByFolder } from '../sidebar/recordFolders/recordFolderPartition';
import { useRecordFolders } from '../sidebar/recordFolders/useRecordFolders';

interface PendingDelete {
  readonly runs: readonly DagRun[];
  readonly label: string;
}

/**
 * DAG run records with user folders: drag a run onto a folder to file it, drop it back on the list
 * to unfile it, stop open runs, and delete single runs or a whole group's finished runs.
 */
export function DagRunRecordsPanel(props: {
  readonly runs: readonly DagRun[];
  readonly workspaceId: string | null;
  readonly gatewayUrl?: string | undefined;
  readonly selectedRunId: string | null;
  readonly directory?: OrganizationDagDirectory | undefined;
  readonly hasSearchQuery: boolean;
  readonly onSelectRun: (run: DagRun) => void;
  readonly onRunsDeleted?: ((dagRunIds: readonly string[]) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const controller = useRecordFolders({
    kind: 'dag',
    workspaceId: props.workspaceId,
    gatewayUrl: props.gatewayUrl,
    enabled: props.workspaceId !== null,
    onItemsRemoved: props.onRunsDeleted,
  });
  const [pending, setPending] = useState<PendingDelete | null>(null);
  const runsById = useMemo(() => new Map<string, DagRun>(props.runs.map((run) => [run.dagRunId, run])), [props.runs]);
  const { byFolder, unfiled } = partitionRecordsByFolder(props.runs, (run) => run.dagRunId, controller);
  const actions: DagRunRecordActions | undefined =
    props.workspaceId === null
      ? undefined
      : {
          onStopRun: (run) => { void controller.stopItem(run.dagRunId); },
          onRequestDelete: (runs, label) => { setPending({ runs, label }); },
        };

  return (
    <div className="space-y-3">
      {actions !== undefined ? (
        <RecordFolderSection
          controller={controller}
          visibleByFolder={byFolder}
          renderItem={(id) => {
            const run = runsById.get(id);
            return run === undefined ? null : (
              <DagRunRecordRow
                key={id}
                run={run}
                selected={props.selectedRunId === id}
                folderTeamName={null}
                rowTestIdPrefix="sidebar-dag-run-"
                actions={actions}
                onSelect={props.onSelectRun}
              />
            );
          }}
        />
      ) : null}
      <RecordUnfileDropZone controller={controller}>
        <DagRunFolderTreeList
          runs={unfiled}
          selectedRunId={props.selectedRunId}
          directory={props.directory}
          hasSearchQuery={props.hasSearchQuery}
          rowTestIdPrefix="sidebar-dag-run-"
          actions={actions}
          onSelectRun={props.onSelectRun}
        />
      </RecordUnfileDropZone>
      {pending !== null ? (
        <RecordConfirmDialog
          title={t('sidebar.records.deleteRunsTitle', { count: pending.runs.length })}
          description={t('sidebar.records.deleteRunsDescription', {
            label: pending.label,
            count: pending.runs.length,
          })}
          cancelLabel={t('common.cancel')}
          onCancel={() => { setPending(null); }}
          actions={[
            {
              label: t('sidebar.records.delete'),
              testId: 'dag-records-confirm-delete',
              tone: 'danger',
              onSelect: () => {
                const ids = pending.runs.map((run) => run.dagRunId);
                setPending(null);
                void controller.deleteItems(ids);
              },
            },
          ]}
        />
      ) : null}
    </div>
  );
}
