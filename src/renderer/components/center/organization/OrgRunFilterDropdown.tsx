import { useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_FOCUS_RING } from '../../../styles/twTokens';
import { ChevronDownIcon, TrashIcon } from '../../icons/MonolineIcons';
import { RecordConfirmDialog } from '../../sidebar/recordFolders/RecordConfirmDialog';
import type { TeamActiveTaskSummary } from './organizationViewContracts';
import { describeError } from '../../../api/gatewayErrors';

export interface OrgRunFilterDropdownProps {
  readonly availableRuns: readonly TeamActiveTaskSummary[];
  readonly selectedRunId: string | null;
  readonly onSelectRunId: (dagRunId: string | null) => void;
  readonly onDeleteRun?: ((run: TeamActiveTaskSummary) => Promise<void>) | undefined;
}

function isCollabEntry(run: TeamActiveTaskSummary): boolean {
  return run.entryKind === 'collab_session';
}

function formatTriggerSummary(
  selectedRun: TeamActiveTaskSummary | undefined,
  allRunsLabel: string,
  turnsLabel: (count: number) => string,
): string {
  if (selectedRun === undefined) return allRunsLabel;
  return `${selectedRun.title} (${turnsLabel(selectedRun.turnsUsed)})`;
}

function RunOptionRow(props: {
  readonly run: TeamActiveTaskSummary;
  readonly selected: boolean;
  readonly canDelete: boolean;
  readonly turnsLabel: string;
  readonly collabBadgeLabel: string;
  readonly deleteLabel: string;
  readonly onSelect: () => void;
  readonly onRequestDelete: () => void;
}): ReactElement {
  const { run, selected, canDelete } = props;
  const collab = isCollabEntry(run);
  return (
    <div
      className={`group flex items-center gap-1 rounded-xl px-1.5 py-1 transition-colors ${
        selected ? 'bg-[var(--secondary)]' : 'hover:bg-[var(--secondary)]/70'
      }`}
    >
      <button
        type="button"
        role="option"
        aria-selected={selected}
        data-testid={`org-collab-run-option-${run.dagRunId}`}
        onClick={props.onSelect}
        className={`flex min-w-0 flex-1 items-center gap-1.5 rounded-lg px-1.5 py-1 text-left text-xs text-[var(--foreground)] cursor-pointer ${TW_FOCUS_RING}`}
      >
        {collab ? (
          <span className="shrink-0 rounded-lg bg-[var(--link-soft)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--link)]">
            {props.collabBadgeLabel}
          </span>
        ) : null}
        <span className="min-w-0 flex-1 truncate font-medium">{run.title}</span>
        <span className="shrink-0 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
          {props.turnsLabel}
        </span>
      </button>
      {canDelete ? (
        <button
          type="button"
          data-testid={`org-collab-run-delete-${run.dagRunId}`}
          aria-label={props.deleteLabel}
          title={props.deleteLabel}
          onClick={(event) => {
            event.stopPropagation();
            props.onRequestDelete();
          }}
          className={`shrink-0 rounded-lg p-1 text-[var(--muted-foreground)] hover:bg-[var(--error-soft)] hover:text-[var(--error)] transition-colors cursor-pointer ${TW_FOCUS_RING}`}
        >
          <TrashIcon className="w-3.5 h-3.5" />
        </button>
      ) : null}
    </div>
  );
}

/** Accessible collaboration/run selector popover with inline hard-delete confirmation per item. */
export function OrgRunFilterDropdown({
  availableRuns,
  selectedRunId,
  onSelectRunId,
  onDeleteRun,
}: OrgRunFilterDropdownProps): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<TeamActiveTaskSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event: MouseEvent): void => {
      const target = event.target;
      if (target instanceof Node && containerRef.current !== null && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const selectedRun =
    selectedRunId !== null
      ? availableRuns.find((run) => run.dagRunId === selectedRunId)
      : undefined;
  const allRunsLabel = t('organization.collab.filterAllRuns');
  const triggerLabel = formatTriggerSummary(selectedRun, allRunsLabel, (count) =>
    t('organization.folder.memberTurns', { count }),
  );

  const handleConfirmDelete = async (): Promise<void> => {
    if (pendingDelete === null || onDeleteRun === undefined || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDeleteRun(pendingDelete);
      setPendingDelete(null);
    } catch (error: unknown) {
      setDeleteError(describeError(error));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative"
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <button
        type="button"
        data-testid="org-collab-run-filter"
        aria-label={allRunsLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setDeleteError(null);
          setOpen((prev) => !prev);
        }}
        className={`inline-flex h-7 max-w-68 items-center gap-1.5 rounded-xl bg-[var(--secondary)]/65 px-2.5 text-xs text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors cursor-pointer ${TW_FOCUS_RING}`}
      >
        {selectedRun !== undefined && isCollabEntry(selectedRun) ? (
          <span className="shrink-0 rounded-lg bg-[var(--link-soft)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--link)]">
            {t('organization.collab.runFilterCollabBadge')}
          </span>
        ) : null}
        <span className="min-w-0 truncate">{triggerLabel}</span>
        <ChevronDownIcon className="w-3.5 h-3.5 shrink-0 text-[var(--muted-foreground)]" />
      </button>

      {open ? (
        <div
          role="listbox"
          data-testid="org-collab-run-filter-menu"
          aria-label={allRunsLabel}
          className="absolute right-0 z-40 mt-1.5 w-80 max-h-72 overflow-y-auto codex-scroll rounded-2xl border border-[var(--border)] bg-[var(--card)] p-1.5 shadow-[var(--shadow-modal)] space-y-0.5"
        >
          <button
            type="button"
            role="option"
            aria-selected={selectedRunId === null}
            data-testid="org-collab-run-option-all"
            onClick={() => {
              onSelectRunId(null);
              setOpen(false);
            }}
            className={`flex w-full items-center rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-[var(--foreground)] transition-colors cursor-pointer ${TW_FOCUS_RING} ${
              selectedRunId === null ? 'bg-[var(--secondary)]' : 'hover:bg-[var(--secondary)]/70'
            }`}
          >
            <span className="truncate">{allRunsLabel}</span>
          </button>

          {availableRuns.map((run) => (
            <RunOptionRow
              key={run.dagRunId}
              run={run}
              selected={selectedRunId === run.dagRunId}
              canDelete={onDeleteRun !== undefined}
              turnsLabel={t('organization.folder.memberTurns', { count: run.turnsUsed })}
              collabBadgeLabel={t('organization.collab.runFilterCollabBadge')}
              deleteLabel={t('organization.collab.deleteRunAria', { title: run.title })}
              onSelect={() => {
                onSelectRunId(run.dagRunId);
                setOpen(false);
              }}
              onRequestDelete={() => {
                setOpen(false);
                setDeleteError(null);
                setPendingDelete(run);
              }}
            />
          ))}
        </div>
      ) : null}

      {deleteError !== null ? (
        <p role="alert" data-testid="org-collab-run-delete-error" className="mt-1 text-[11px] text-[var(--error)]">
          {deleteError}
        </p>
      ) : null}

      {pendingDelete !== null ? (
        <RecordConfirmDialog
          title={t('organization.collab.deleteRunTitle', { title: pendingDelete.title })}
          description={t(
            isCollabEntry(pendingDelete)
              ? 'organization.collab.deleteCollabDescription'
              : 'organization.collab.deleteDagRunDescription',
            { title: pendingDelete.title },
          )}
          cancelLabel={t('common.cancel')}
          onCancel={() => {
            if (!deleting) setPendingDelete(null);
          }}
          actions={[
            {
              label: deleting ? t('sidebar.deleting') : t('sidebar.records.delete'),
              testId: 'org-collab-run-confirm-delete',
              tone: 'danger',
              onSelect: () => {
                void handleConfirmDelete();
              },
            },
          ]}
        />
      ) : null}
    </div>
  );
}
