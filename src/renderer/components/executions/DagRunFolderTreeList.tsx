import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { DagRun } from '../../api/types';
import { TW_FOCUS_RING } from '../../styles/twTokens';
import { dagRunStateLabelKey } from '../common/dagRunStateLabels';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  FolderClosedIcon,
  FolderOpenIcon,
  OrganizationHierarchyIcon,
  ProfilesIcon,
  TrashIcon,
} from '../icons/MonolineIcons';
import { writeRecordDrag } from '../sidebar/recordFolders/recordFolderDnd';
import { RecordRowActions } from '../sidebar/recordFolders/RecordRowActions';
import {
  cleanDagRunDisplayTitle,
  groupDagRunsIntoFolders,
  isDagRunActiveOrReview,
  isDagRunReview,
  type DagRunFolderGroup,
  type DagRunOrganizationSection,
  type OrganizationDagDirectory,
} from './dagRunFolderGrouping';

function runStatusDotClass(run: DagRun): string {
  if (isDagRunReview(run)) return 'bg-[var(--warning)]';
  if (isDagRunActiveOrReview(run)) return 'bg-[var(--success)]';
  if (run.state === 'ABORTED') return 'bg-[var(--error)]';
  return 'bg-[var(--muted-foreground)]';
}

function resolveSectionTitle(section: DagRunOrganizationSection, t: TFunction): string {
  if (section.kind === 'standalone') {
    return t('sidebar.modes.executionsStandaloneFolder');
  }
  if (section.isCurrentOrganization) {
    return section.organizationName !== null
      ? t('sidebar.modes.executionsOrgCurrent', { name: section.organizationName })
      : t('sidebar.modes.executionsOrgCurrentFallback');
  }
  return section.organizationName !== null
    ? t('sidebar.modes.executionsOrgArchived', { name: section.organizationName })
    : t('sidebar.modes.executionsOrgArchivedFallback');
}

function resolveFolderTitle(folder: DagRunFolderGroup, isStandalone: boolean, t: TFunction): string {
  if (isStandalone) return t('sidebar.modes.executionsStandaloneFolder');
  if (folder.isSharedOrgFolder) return t('sidebar.modes.executionsOrgSharedTeam');
  if (folder.teamName !== null && folder.teamName.length > 0) return folder.teamName;
  const shortId = (folder.teamId ?? 'team').slice(0, 6);
  return t('sidebar.modes.executionsTeamFallback', { id: shortId });
}

function DagRunItemButton({
  run,
  selected,
  folderTeamName,
  rowTestIdPrefix,
  onSelect,
}: {
  readonly run: DagRun;
  readonly selected: boolean;
  readonly folderTeamName: string | null;
  readonly rowTestIdPrefix?: string | undefined;
  readonly onSelect: (run: DagRun) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const cleaned = cleanDagRunDisplayTitle(run.title, folderTeamName);
  const timeLabel = new Intl.DateTimeFormat(i18n.language, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(run.updatedAtMs);

  return (
    <button
      type="button"
      data-testid={rowTestIdPrefix !== undefined ? `${rowTestIdPrefix}${run.dagRunId}` : undefined}
      aria-current={selected ? 'true' : undefined}
      onClick={() => { onSelect(run); }}
      className={`w-full space-y-1 rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer ${TW_FOCUS_RING} ${
        selected ? 'bg-[var(--secondary)]' : 'hover:bg-[var(--secondary)]/70'
      }`}
    >
      <div className="flex min-w-0 items-start gap-2">
        <span
          aria-hidden="true"
          className={`mt-1.5 size-2 shrink-0 rounded-full ${runStatusDotClass(run)}`}
        />
        <span className="min-w-0 flex-1 line-clamp-2 text-xs font-medium leading-snug text-[var(--foreground)]">
          {cleaned.title}
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-1.5 pl-4 text-[11px] text-[var(--muted-foreground)] tabular-nums">
        <div className="flex items-center gap-1.5">
          <span>{t(dagRunStateLabelKey(run.state))}</span>
          {cleaned.isCollab ? (
            <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]">
              {t('sidebar.modes.executionsCollabBadge')}
            </span>
          ) : null}
          {cleaned.roundBadge !== null ? (
            <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
              {cleaned.roundBadge}
            </span>
          ) : null}
        </div>
        <span className="font-mono">{timeLabel}</span>
      </div>
    </button>
  );
}

/** Record actions a DAG run row offers: stop while open, delete (with confirmation) always. */
export interface DagRunRecordActions {
  readonly onStopRun?: ((run: DagRun) => void) | undefined;
  readonly onRequestDelete?: ((runs: readonly DagRun[], label: string) => void) | undefined;
}

export function DagRunRecordRow({
  run,
  selected,
  folderTeamName,
  rowTestIdPrefix,
  actions,
  onSelect,
}: {
  readonly run: DagRun;
  readonly selected: boolean;
  readonly folderTeamName: string | null;
  readonly rowTestIdPrefix?: string | undefined;
  readonly actions?: DagRunRecordActions | undefined;
  readonly onSelect: (run: DagRun) => void;
}): ReactElement {
  const cleaned = cleanDagRunDisplayTitle(run.title, folderTeamName);
  return (
    <div
      draggable={actions !== undefined}
      onDragStart={(event) => { writeRecordDrag(event, 'dag', run.dagRunId); }}
      className="group flex items-start gap-0.5 rounded-xl pr-1"
    >
      <DagRunItemButton
        run={run}
        selected={selected}
        folderTeamName={folderTeamName}
        rowTestIdPrefix={rowTestIdPrefix}
        onSelect={onSelect}
      />
      {actions !== undefined ? (
        <span className="pt-1.5">
          <RecordRowActions
            itemId={run.dagRunId}
            running={isDagRunActiveOrReview(run)}
            onStop={actions.onStopRun !== undefined ? () => { actions.onStopRun?.(run); } : undefined}
            onDelete={
              actions.onRequestDelete !== undefined
                ? () => { actions.onRequestDelete?.([run], cleaned.title); }
                : undefined
            }
          />
        </span>
      ) : null}
    </div>
  );
}

function CollapsibleDagFolder({
  folder,
  isStandalone,
  expanded,
  selectedRunId,
  rowTestIdPrefix,
  actions,
  onToggle,
  onSelectRun,
}: {
  readonly folder: DagRunFolderGroup;
  readonly isStandalone: boolean;
  readonly expanded: boolean;
  readonly selectedRunId: string | null;
  readonly rowTestIdPrefix?: string | undefined;
  readonly actions?: DagRunRecordActions | undefined;
  readonly onToggle: () => void;
  readonly onSelectRun: (run: DagRun) => void;
}): ReactElement {
  const { t } = useTranslation();
  const title = resolveFolderTitle(folder, isStandalone, t);
  const finishedRuns = folder.runs.filter((run) => !isDagRunActiveOrReview(run));
  return (
    <div className="space-y-1">
      <div className="group flex items-center gap-0.5 rounded-xl pr-1 hover:bg-[var(--secondary)]/60">
      <button
        type="button"
        data-testid={`dag-folder-toggle-${folder.folderKey}`}
        aria-expanded={expanded}
        onClick={onToggle}
        className={`flex flex-1 min-w-0 items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left text-xs font-medium text-[var(--foreground)] transition-colors cursor-pointer ${TW_FOCUS_RING}`}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {expanded ? (
            <ChevronDownIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
          ) : (
            <ChevronRightIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
          )}
          {isStandalone ? (
            <ProfilesIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
          ) : expanded ? (
            <FolderOpenIcon className="size-3.5 shrink-0 text-[var(--link)]" />
          ) : (
            <FolderClosedIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
          )}
          <span className="truncate">{title}</span>
          {folder.isRetiredTeam ? (
            <span className="shrink-0 rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 text-[11px] text-[var(--muted-foreground)]">
              {t('sidebar.modes.executionsRetiredTeamBadge')}
            </span>
          ) : null}
        </span>

        <span className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
          {folder.activeCount > 0 ? (
            <span
              aria-hidden="true"
              className={`size-1.5 rounded-full ${
                folder.hasReview ? 'bg-[var(--warning)]' : 'bg-[var(--success)]'
              }`}
            />
          ) : null}
          <span>{folder.runs.length}</span>
        </span>
      </button>
      {actions?.onRequestDelete !== undefined && finishedRuns.length > 0 ? (
        <button
          type="button"
          data-testid={`dag-folder-clear-${folder.folderKey}`}
          aria-label={t('sidebar.records.clearFinished')}
          title={t('sidebar.records.clearFinished')}
          onClick={() => { actions.onRequestDelete?.(finishedRuns, title); }}
          className={`p-1 rounded-lg text-[var(--muted-foreground)] shrink-0 w-0 overflow-hidden opacity-0 group-hover:w-auto group-hover:opacity-100 group-focus-within:w-auto group-focus-within:opacity-100 hover:bg-[var(--error-soft)] hover:text-[var(--error)] transition-opacity cursor-pointer ${TW_FOCUS_RING}`}
        >
          <TrashIcon className="w-3.5 h-3.5" />
        </button>
      ) : null}
      </div>

      {expanded ? (
        <div className="space-y-0.5 pl-2.5 border-l border-[var(--card-border)]/70 ml-3">
          {folder.runs.map((run) => (
            <DagRunRecordRow
              key={run.dagRunId}
              run={run}
              selected={selectedRunId === run.dagRunId}
              folderTeamName={folder.teamName}
              rowTestIdPrefix={rowTestIdPrefix}
              actions={actions}
              onSelect={onSelectRun}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function DagRunFolderTreeList({
  runs,
  selectedRunId,
  directory,
  hasSearchQuery = false,
  rowTestIdPrefix,
  actions,
  onSelectRun,
}: {
  readonly runs: readonly DagRun[];
  readonly selectedRunId: string | null;
  readonly directory?: OrganizationDagDirectory | undefined;
  readonly hasSearchQuery?: boolean | undefined;
  readonly rowTestIdPrefix?: string | undefined;
  readonly actions?: DagRunRecordActions | undefined;
  readonly onSelectRun: (run: DagRun) => void;
}): ReactElement {
  const { t } = useTranslation();
  const sections = useMemo(() => groupDagRunsIntoFolders(runs, directory), [runs, directory]);
  const [folderOverrides, setFolderOverrides] = useState<Readonly<Record<string, boolean>>>({});
  const [sectionOverrides, setSectionOverrides] = useState<Readonly<Record<string, boolean>>>({});

  return (
    <div className="space-y-2.5">
      {sections.map((section) => {
        if (section.kind === 'standalone') {
          const folder = section.folders[0];
          if (folder === undefined) return null;
          const containsSelected = folder.runs.some((r) => r.dagRunId === selectedRunId);
          const expanded =
            hasSearchQuery ||
            (folderOverrides[folder.folderKey] ?? (folder.defaultExpanded || containsSelected));
          return (
            <CollapsibleDagFolder
              key={section.sectionKey}
              folder={folder}
              isStandalone={true}
              expanded={expanded}
              selectedRunId={selectedRunId}
              rowTestIdPrefix={rowTestIdPrefix}
              actions={actions}
              onToggle={() => {
                setFolderOverrides((prev) => ({ ...prev, [folder.folderKey]: !expanded }));
              }}
              onSelectRun={onSelectRun}
            />
          );
        }

        const sectionHasSelected = section.folders.some((f) =>
          f.runs.some((r) => r.dagRunId === selectedRunId),
        );
        const sectionExpanded =
          hasSearchQuery ||
          (sectionOverrides[section.sectionKey] ??
            (section.defaultExpanded || sectionHasSelected));

        return (
          <section key={section.sectionKey} className="space-y-1">
            <button
              type="button"
              data-testid={`dag-org-toggle-${section.sectionKey}`}
              aria-expanded={sectionExpanded}
              onClick={() => {
                setSectionOverrides((prev) => ({
                  ...prev,
                  [section.sectionKey]: !sectionExpanded,
                }));
              }}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-[11px] font-semibold text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors cursor-pointer ${TW_FOCUS_RING}`}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                {sectionExpanded ? (
                  <ChevronDownIcon className="size-3 shrink-0" />
                ) : (
                  <ChevronRightIcon className="size-3 shrink-0" />
                )}
                <OrganizationHierarchyIcon className="size-3.5 shrink-0" />
                <span className="truncate">{resolveSectionTitle(section, t)}</span>
              </span>
              <span className="font-mono tabular-nums shrink-0">{section.totalRuns}</span>
            </button>

            {sectionExpanded ? (
              <div className="space-y-1 pl-1">
                {section.folders.map((folder) => {
                  const containsSelected = folder.runs.some((r) => r.dagRunId === selectedRunId);
                  const folderExpanded =
                    hasSearchQuery ||
                    (folderOverrides[folder.folderKey] ??
                      (folder.defaultExpanded || containsSelected));
                  return (
                    <CollapsibleDagFolder
                      key={folder.folderKey}
                      folder={folder}
                      isStandalone={false}
                      expanded={folderExpanded}
                      selectedRunId={selectedRunId}
                      rowTestIdPrefix={rowTestIdPrefix}
                      actions={actions}
                      onToggle={() => {
                        setFolderOverrides((prev) => ({
                          ...prev,
                          [folder.folderKey]: !folderExpanded,
                        }));
                      }}
                      onSelectRun={onSelectRun}
                    />
                  );
                })}
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
