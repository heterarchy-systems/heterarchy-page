import { useState, type DragEvent, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ProjectListState } from '../../app/projectSelection';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY } from '../../styles/twTokens';
import { AlertIcon, FolderOpenIcon, RefreshIcon } from '../icons/MonolineIcons';

export interface ProjectGateViewProps {
  readonly projects: ProjectListState;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onPickWorkspace: () => void;
  /** Null when a dropped folder's path cannot be read (browser preview). */
  readonly onDropFolder: ((file: File) => void) | null;
  readonly onRetry: () => void;
}

function hasFiles(event: DragEvent<HTMLElement>): boolean {
  return Array.from(event.dataTransfer.types).includes('Files');
}

/**
 * Shown in place of every project view while no project is selected: the first-run screen when the
 * gateway lists no project, a prompt to pick one otherwise, and its own wording while loading or failed.
 */
export function ProjectGateView({
  projects,
  busy,
  error,
  onPickWorkspace,
  onDropFolder,
  onRetry,
}: ProjectGateViewProps): ReactElement {
  const { t } = useTranslation();
  const [dragging, setDragging] = useState(false);
  const firstRun = projects.status === 'ready' && projects.projects.length === 0;
  const canRegister = projects.status === 'ready';

  const dropHandlers =
    canRegister && onDropFolder !== null
      ? {
          onDragOver: (event: DragEvent<HTMLElement>): void => {
            if (!hasFiles(event)) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
            setDragging(true);
          },
          onDragLeave: (): void => {
            setDragging(false);
          },
          onDrop: (event: DragEvent<HTMLElement>): void => {
            event.preventDefault();
            setDragging(false);
            const file = event.dataTransfer.files.item(0);
            if (file !== null && !busy) onDropFolder(file);
          },
        }
      : {};

  return (
    <section
      aria-labelledby="project-gate-title"
      data-testid="project-gate"
      {...dropHandlers}
      className={`flex-1 flex items-center justify-center px-8 ${dragging ? 'bg-[var(--secondary)]' : ''}`}
    >
      <div className="w-full max-w-md text-center space-y-3">
        <div className="w-9 h-9 mx-auto rounded-xl bg-[var(--secondary)] flex items-center justify-center text-[var(--muted-foreground)]">
          <FolderOpenIcon className="w-4 h-4" />
        </div>
        <h2 id="project-gate-title" className="text-base font-semibold text-[var(--foreground)]">
          {t(firstRun ? 'projects.gate.firstRunTitle' : 'projects.gate.chooseTitle')}
        </h2>
        {projects.status === 'loading' ? (
          <p role="status" className="text-xs text-[var(--muted-foreground)]">{t('projects.gate.loading')}</p>
        ) : null}
        {projects.status === 'failed' ? (
          <div className="space-y-3">
            <p role="alert" className="text-xs text-[var(--error)]">{t('projects.gate.failed')}</p>
            <button type="button" onClick={onRetry} className={TW_BTN_SECONDARY}>
              <RefreshIcon className="w-3.5 h-3.5" />
              <span>{t('projects.gate.retry')}</span>
            </button>
          </div>
        ) : null}
        {canRegister ? (
          <div className="space-y-3">
            <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
              {t(firstRun ? 'projects.gate.firstRunBody' : 'projects.gate.chooseBody')}
            </p>
            <button type="button" onClick={onPickWorkspace} disabled={busy} className={TW_BTN_PRIMARY}>
              <span>{t(busy ? 'projects.gate.registering' : 'projects.gate.pick')}</span>
            </button>
            {onDropFolder !== null ? (
              <p className="text-[11px] text-[var(--muted-foreground)]">{t('projects.gate.dropHint')}</p>
            ) : null}
          </div>
        ) : null}
        {error !== null ? (
          <p role="alert" className="flex items-start justify-center gap-1.5 text-xs text-[var(--error)]">
            <AlertIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{error}</span>
          </p>
        ) : null}
      </div>
    </section>
  );
}
