import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { DagBlueprintDraftItem, DagRun, ScheduledJobItem } from '../../api/types';
import { TW_FOCUS_RING } from '../../styles/twTokens';
import { DagRunRecordsPanel } from '../executions/DagRunRecordsPanel';
import type { OrganizationDagDirectory } from '../executions/dagRunFolderGrouping';
import { PlusIcon } from '../icons/MonolineIcons';

export function SidebarModeHeader(props: {
  readonly title: string;
  readonly count: number;
  readonly actionLabel: string;
  readonly actionTestId: string;
  readonly onAction: () => void;
}): ReactElement {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 px-1">
        <h2 className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
          {props.title}
        </h2>
        <span className="rounded-full bg-[var(--secondary)] px-2 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
          {props.count}
        </span>
      </div>
      <button
        type="button"
        data-testid={props.actionTestId}
        onClick={props.onAction}
        className={`flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--foreground)] px-3 py-2 text-xs font-medium text-[var(--background)] hover:opacity-90 transition-opacity cursor-pointer ${TW_FOCUS_RING}`}
      >
        <PlusIcon className="size-3.5" />
        <span>{props.actionLabel}</span>
      </button>
    </div>
  );
}

export function ExecutionsSidebarList(props: {
  readonly runs: readonly DagRun[];
  readonly selectedRunId: string | null;
  readonly dagDirectory?: OrganizationDagDirectory | undefined;
  readonly blueprintDrafts?: readonly DagBlueprintDraftItem[] | undefined;
  readonly selectedBlueprintId?: string | null | undefined;
  readonly normalizedQuery: string;
  readonly workspaceId?: string | null | undefined;
  readonly gatewayUrl?: string | undefined;
  readonly onSelectRun: (run: DagRun) => void;
  readonly onRunsDeleted?: ((dagRunIds: readonly string[]) => void) | undefined;
  readonly onSelectBlueprint?: ((draft: DagBlueprintDraftItem) => void) | undefined;
  readonly onNewDagRun: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const filtered =
    props.normalizedQuery.length === 0
      ? props.runs
      : props.runs.filter((run) => {
          const teamInfo =
            run.teamId !== undefined && run.teamId !== null
              ? props.dagDirectory?.teamsById.get(run.teamId)
              : undefined;
          const searchable = `${run.title} ${run.dagRunId} ${teamInfo?.teamName ?? ''} ${teamInfo?.organizationName ?? ''}`;
          return searchable.toLowerCase().includes(props.normalizedQuery);
        });
  const sorted = [...filtered].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  const drafts = props.blueprintDrafts ?? [];
  const filteredDrafts =
    props.normalizedQuery.length === 0
      ? drafts
      : drafts.filter((draft) =>
          `${draft.title} ${draft.promptText}`.toLowerCase().includes(props.normalizedQuery),
        );

  return (
    <div data-testid="sidebar-executions-list" className="space-y-3">
      <SidebarModeHeader
        title={t('sidebar.modes.executionsTitle')}
        count={sorted.length + filteredDrafts.length}
        actionLabel={t('sidebar.modes.executionsAction')}
        actionTestId="sidebar-new-dag-btn"
        onAction={props.onNewDagRun}
      />
      {filteredDrafts.length > 0 ? (
        <section className="space-y-1">
          <div className="flex items-center justify-between px-2 py-0.5 text-[11px] text-[var(--muted-foreground)]">
            <span className="font-medium">{t('sidebar.modes.executionsBlueprintsGroup')}</span>
            <span className="font-mono tabular-nums">{filteredDrafts.length}</span>
          </div>
          {filteredDrafts.map((draft) => {
            const active = props.selectedBlueprintId === draft.id;
            const sliceCount = draft.blueprint?.slices.length ?? 0;
            return (
              <button
                key={draft.id}
                type="button"
                data-testid={`sidebar-dag-blueprint-${draft.id}`}
                aria-current={active ? 'true' : undefined}
                onClick={() => {
                  props.onSelectBlueprint?.(draft);
                }}
                className={`w-full space-y-1 rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer ${TW_FOCUS_RING} ${
                  active ? 'bg-[var(--secondary)]' : 'hover:bg-[var(--secondary)]/70'
                }`}
              >
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <span className="truncate text-xs font-medium text-[var(--foreground)]">
                    {draft.title}
                  </span>
                  <span className="shrink-0 rounded-full bg-[var(--link-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--link)]">
                    {t('sidebar.modes.executionsBlueprintTag')}
                  </span>
                </div>
                {sliceCount > 0 ? (
                  <p className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
                    {t('sidebar.modes.executionsBlueprintSlices', { count: sliceCount })}
                  </p>
                ) : null}
              </button>
            );
          })}
        </section>
      ) : null}
      {sorted.length === 0 && filteredDrafts.length === 0 ? (
        <p className="px-2 py-6 text-center text-xs text-[var(--muted-foreground)]">
          {t('sidebar.modes.executionsEmpty')}
        </p>
      ) : sorted.length > 0 ? (
        <DagRunRecordsPanel
          runs={sorted}
          workspaceId={props.workspaceId ?? null}
          gatewayUrl={props.gatewayUrl}
          selectedRunId={props.selectedRunId}
          directory={props.dagDirectory}
          hasSearchQuery={props.normalizedQuery.length > 0}
          onSelectRun={props.onSelectRun}
          onRunsDeleted={props.onRunsDeleted}
        />
      ) : null}
    </div>
  );
}

function ScheduleSidebarRow(props: {
  readonly job: ScheduledJobItem;
  readonly active: boolean;
  readonly onSelect: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { job, active } = props;
  const isPending = job.approvalState === 'pending_ceo_approval';
  const statusClass = isPending
    ? 'bg-[var(--warning-soft)] text-[var(--warning)] font-medium'
    : job.enabled
      ? 'bg-[var(--success-soft)] text-[var(--success)] font-medium'
      : 'bg-[var(--secondary)] text-[var(--muted-foreground)]';
  const statusLabel = isPending
    ? t('sidebar.modes.scheduledPending')
    : job.enabled
      ? t('sidebar.modes.scheduledActive')
      : t('sidebar.modes.scheduledPaused');

  return (
    <button
      type="button"
      data-testid={`sidebar-schedule-item-${job.scheduleId}`}
      aria-current={active ? 'true' : undefined}
      onClick={props.onSelect}
      className={`w-full space-y-1.5 rounded-xl px-2.5 py-2.5 text-left transition-colors cursor-pointer ${TW_FOCUS_RING} ${
        active ? 'bg-[var(--secondary)]' : 'hover:bg-[var(--secondary)]/70'
      }`}
    >
      <span className="block truncate text-xs font-medium text-[var(--foreground)]">
        {job.title}
      </span>
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className={`rounded-full px-2 py-0.5 leading-none ${statusClass}`}>
          {statusLabel}
        </span>
        <span className="truncate font-mono text-[var(--muted-foreground)] tabular-nums">
          {job.frequencyLabel}
        </span>
      </div>
    </button>
  );
}

export function SchedulesSidebarList(props: {
  readonly schedules: readonly ScheduledJobItem[];
  readonly selectedScheduleId: string | null;
  readonly normalizedQuery: string;
  readonly onSelectSchedule: (scheduleId: string) => void;
  readonly onNewSchedule: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const filtered =
    props.normalizedQuery.length === 0
      ? props.schedules
      : props.schedules.filter((job) =>
          `${job.title} ${job.frequencyLabel}`.toLowerCase().includes(props.normalizedQuery),
        );
  const pending = filtered.filter((job) => job.approvalState === 'pending_ceo_approval');
  const regular = filtered.filter((job) => job.approvalState !== 'pending_ceo_approval');

  return (
    <div data-testid="sidebar-schedules-list" className="space-y-3">
      <SidebarModeHeader
        title={t('sidebar.modes.scheduledTitle')}
        count={filtered.length}
        actionLabel={t('sidebar.modes.scheduledAction')}
        actionTestId="sidebar-new-schedule-btn"
        onAction={props.onNewSchedule}
      />
      {filtered.length === 0 ? (
        <p className="px-2 py-6 text-center text-xs text-[var(--muted-foreground)]">
          {t('sidebar.modes.scheduledEmpty')}
        </p>
      ) : (
        <>
          {pending.length > 0 ? (
            <section className="space-y-1">
              <h3 className="px-2 py-0.5 text-[11px] font-medium text-[var(--warning)]">
                {t('sidebar.modes.scheduledPendingGroup')}
              </h3>
              {pending.map((job) => (
                <ScheduleSidebarRow
                  key={job.scheduleId}
                  job={job}
                  active={props.selectedScheduleId === job.scheduleId}
                  onSelect={() => {
                    props.onSelectSchedule(job.scheduleId);
                  }}
                />
              ))}
            </section>
          ) : null}
          {regular.length > 0 ? (
            <section className="space-y-1">
              <h3 className="px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]">
                {t('sidebar.modes.scheduledListGroup')}
              </h3>
              {regular.map((job) => (
                <ScheduleSidebarRow
                  key={job.scheduleId}
                  job={job}
                  active={props.selectedScheduleId === job.scheduleId}
                  onSelect={() => {
                    props.onSelectSchedule(job.scheduleId);
                  }}
                />
              ))}
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
