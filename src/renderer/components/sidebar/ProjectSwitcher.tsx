import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  projectSwitcherOptionText,
  switcherGovernanceWarningCount,
  type InboxSwitcherState,
} from '../../app/ownerDecisionInboxState';
import type { ProjectListState } from '../../app/projectSelection';
import { FolderClosedIcon } from '../icons/MonolineIcons';

export interface ProjectSwitcherProps {
  readonly projects: ProjectListState;
  readonly selectedProjectId: string | null;
  /** The remembered or selected project is no longer listed, so the selection was cleared. */
  readonly vanished: boolean;
  /** A re-read failed; the list shown is the last one read. */
  readonly readFailed: boolean;
  readonly inboxState?: InboxSwitcherState | undefined;
  readonly onSelectProject: (projectId: string) => void;
  readonly onOpenStartScreen?: (() => void) | undefined;
}

function statusKey(
  projects: ProjectListState,
  vanished: boolean,
  readFailed: boolean,
): 'projects.switcher.loading' | 'projects.switcher.failed' | 'projects.switcher.none' | 'projects.switcher.vanished' | null {
  if (projects.status === 'loading') return 'projects.switcher.loading';
  if (projects.status === 'failed' || readFailed) return 'projects.switcher.failed';
  if (vanished) return 'projects.switcher.vanished';
  return projects.projects.length === 0 ? 'projects.switcher.none' : null;
}

/** Global project switcher: gateway projects only; choosing one opens its block on 대화. */
export function ProjectSwitcher({
  projects,
  selectedProjectId,
  vanished,
  readFailed,
  inboxState,
  onSelectProject,
  onOpenStartScreen,
}: ProjectSwitcherProps): ReactElement {
  const { t } = useTranslation();
  const listed = projects.status === 'ready' ? projects.projects : [];
  const status = statusKey(projects, vanished, readFailed);
  const selected = listed.some((project) => project.projectId === selectedProjectId) ? selectedProjectId : null;
  const loadedCounts = inboxState?.kind === 'loaded' ? inboxState.byProject : null;
  const countsByProjectId = loadedCounts !== null ? new Map(loadedCounts.map((entry) => [entry.projectId, entry])) : null;
  const warningCount =
    loadedCounts !== null ? switcherGovernanceWarningCount(listed.map((p) => p.projectId), loadedCounts) : 0;
  return (
    <div className="min-w-0 flex-1 space-y-1">
      {listed.length > 0 ? (
        <div className="flex items-center gap-1.5 min-w-0">
          <select
            aria-label={t('projects.switcher.label')}
            data-testid="project-switcher"
            value={selected ?? ''}
            onChange={(event) => {
              if (event.target.value !== '') onSelectProject(event.target.value);
            }}
            className="min-w-0 flex-1 px-2.5 py-1 rounded-xl border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-semibold text-[var(--foreground)] transition-colors cursor-pointer"
          >
            {selected === null ? <option value="">{t('projects.switcher.choose')}</option> : null}
            {listed.map((project) => {
              const entry = countsByProjectId?.get(project.projectId);
              const label =
                countsByProjectId === null
                  ? project.displayName
                  : projectSwitcherOptionText(project.displayName, entry, (count) =>
                      t('projects.switcher.scheduleCount', { count }),
                    );
              return (
                <option key={project.projectId} value={project.projectId}>
                  {label}
                </option>
              );
            })}
          </select>
          {onOpenStartScreen !== undefined ? (
            <button
              type="button"
              data-testid="switcher-open-start-screen"
              aria-label={t('sidebar.allWorkspaces')}
              title={t('sidebar.allWorkspaces')}
              onClick={onOpenStartScreen}
              className="shrink-0 p-1.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
            >
              <FolderClosedIcon className="w-3.5 h-3.5" />
            </button>
          ) : null}
          {warningCount > 0 ? (
            <span
              data-testid="switcher-governance-pill"
              title={t('projects.switcher.openGovernanceTitle', { count: warningCount })}
              aria-label={t('projects.switcher.openGovernanceTitle', { count: warningCount })}
              className="shrink-0 px-1.5 py-0.5 rounded-full bg-[var(--warning-soft)] border border-[var(--warning)]/30 text-[11px] font-semibold tabular-nums text-[var(--warning)]"
            >
              {warningCount}
            </span>
          ) : null}
        </div>
      ) : (
        <span>{t('projects.switcher.label')}</span>
      )}
      {inboxState?.kind === 'unknown' && listed.length > 0 ? (
        <p data-testid="switcher-decisions-unknown" role="status" className="text-[11px] leading-snug text-[var(--muted-foreground)]">
          {t('projects.switcher.decisionsUnknown')}
        </p>
      ) : null}
      {status !== null ? (
        <p role="status" className="text-[11px] leading-snug text-[var(--muted-foreground)]">
          {t(status)}
        </p>
      ) : null}
    </div>
  );
}
