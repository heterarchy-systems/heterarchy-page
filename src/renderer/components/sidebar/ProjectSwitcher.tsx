import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ProjectListState } from '../../app/projectSelection';

export interface ProjectSwitcherProps {
  readonly projects: ProjectListState;
  readonly selectedProjectId: string | null;
  /** The remembered or selected project is no longer listed, so the selection was cleared. */
  readonly vanished: boolean;
  /** A re-read failed; the list shown is the last one read. */
  readonly readFailed: boolean;
  readonly onSelectProject: (projectId: string) => void;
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
  onSelectProject,
}: ProjectSwitcherProps): ReactElement {
  const { t } = useTranslation();
  const listed = projects.status === 'ready' ? projects.projects : [];
  const status = statusKey(projects, vanished, readFailed);
  const selected = listed.some((project) => project.projectId === selectedProjectId) ? selectedProjectId : null;
  return (
    <div className="min-w-0 flex-1 space-y-1">
      {listed.length > 0 ? (
        <select
          aria-label={t('projects.switcher.label')}
          data-testid="project-switcher"
          value={selected ?? ''}
          onChange={(event) => {
            if (event.target.value !== '') onSelectProject(event.target.value);
          }}
          className="w-full px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs font-medium text-[var(--foreground)]"
        >
          {selected === null ? <option value="">{t('projects.switcher.choose')}</option> : null}
          {listed.map((project) => (
            <option key={project.projectId} value={project.projectId}>
              {project.displayName}
            </option>
          ))}
        </select>
      ) : (
        <span>{t('projects.switcher.label')}</span>
      )}
      {status !== null ? (
        <p role="status" className="text-[11px] leading-snug text-[var(--muted-foreground)]">
          {t(status)}
        </p>
      ) : null}
    </div>
  );
}
