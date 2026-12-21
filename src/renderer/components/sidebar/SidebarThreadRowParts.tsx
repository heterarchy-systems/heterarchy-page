import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckIcon,
  CloseIcon,
  DiscussionIcon,
  EditPencilIcon,
  GitBranchForkIcon,
  GitBranchIcon,
  PlanCheckIcon,
  StarIcon,
  StopSquareIcon,
  TrashIcon,
} from '../icons/MonolineIcons';
import type { ThreadSummary } from '../types/uiModels';

type ThreadSection = 'project' | 'recent';

function ExecutionThreadIcon({ thread }: { readonly thread: ThreadSummary }): ReactElement {
  if (thread.executionMode === 'dag') {
    return (
      <GitBranchIcon
        className="w-3.5 h-3.5 text-[var(--debate-sage-accent)] shrink-0"
        active={thread.status === 'running'}
      />
    );
  }
  return <PlanCheckIcon className="w-3.5 h-3.5 text-[var(--debate-butter-accent)] shrink-0" />;
}

export function ThreadRenameEditor({
  thread,
  section,
  editPadClass,
  onRenameThread,
  onClose,
}: {
  readonly thread: ThreadSummary;
  readonly section: ThreadSection;
  readonly editPadClass: string;
  readonly onRenameThread?: ((thread: ThreadSummary, newTitle: string) => void) | undefined;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const [draftTitle, setDraftTitle] = useState(thread.title);

  const commitRename = (): void => {
    const trimmed = draftTitle.trim();
    onClose();
    if (trimmed.length > 0 && trimmed !== thread.title) {
      onRenameThread?.(thread, trimmed);
    }
  };

  return (
    <div className={`flex-1 min-w-0 flex items-center gap-1 ${editPadClass}`}>
      <input
        type="text"
        data-testid={`rename-${section}-thread-input-${thread.id}`}
        aria-label={t('threads.renameInput')}
        value={draftTitle}
        onChange={(event) => {
          setDraftTitle(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commitRename();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            onClose();
          }
        }}
        className="flex-1 min-w-0 px-2 py-0.5 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs text-[var(--foreground)] focus:outline-none"
      />
      <button
        type="button"
        data-testid={`save-rename-${section}-thread-${thread.id}`}
        aria-label={t('threads.renameSave')}
        title={t('threads.renameSave')}
        onClick={commitRename}
        className="p-1 rounded-lg text-[var(--success)] hover:bg-[var(--card)] shrink-0"
      >
        <CheckIcon className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        data-testid={`cancel-rename-${section}-thread-${thread.id}`}
        aria-label={t('threads.renameCancel')}
        title={t('threads.renameCancel')}
        onClick={onClose}
        className="p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--card)] shrink-0"
      >
        <CloseIcon className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

function BranchChildMarks({
  thread,
  section,
  isLastSibling,
  isExecution,
  showPulseDot,
}: {
  readonly thread: ThreadSummary;
  readonly section: ThreadSection;
  readonly isLastSibling: boolean;
  readonly isExecution: boolean;
  readonly showPulseDot: boolean;
}): ReactElement {
  const stemLeft = section === 'project' ? 'left-1.5' : 'left-1';
  const pulseTone = thread.status === 'running' ? 'bg-[var(--debate-butter-accent)]' : 'bg-[var(--link)]';
  return (
    <>
      <span
        data-tree-connector={isLastSibling ? 'elbow' : 'tee'}
        aria-hidden="true"
        className="relative inline-flex w-4 h-5 shrink-0 items-center"
      >
        {isLastSibling ? (
          <span
            className={`absolute ${stemLeft} -top-1.5 bottom-1/2 w-2.5 border-l border-b border-[var(--border)] rounded-bl-lg`}
          />
        ) : (
          <>
            <span className={`absolute ${stemLeft} -top-1.5 -bottom-1.5 w-px bg-[var(--border)]`} />
            <span className={`absolute ${stemLeft} top-1/2 w-2.5 h-px bg-[var(--border)]`} />
          </>
        )}
      </span>
      {showPulseDot ? (
        <span
          data-testid={`thread-pulse-dot-${thread.id}`}
          aria-hidden="true"
          className={`debate-spark-dot w-1.5 h-1.5 rounded-full ${pulseTone} shrink-0`}
        />
      ) : null}
      {isExecution ? (
        <ExecutionThreadIcon thread={thread} />
      ) : (
        <GitBranchForkIcon className="w-3 h-3 text-[var(--debate-muted)] shrink-0" />
      )}
    </>
  );
}

function RootThreadMarks({
  thread,
  section,
  isExecution,
  showPulseDot,
}: {
  readonly thread: ThreadSummary;
  readonly section: ThreadSection;
  readonly isExecution: boolean;
  readonly showPulseDot: boolean;
}): ReactElement | null {
  if (thread.kind === 'discussion') {
    return (
      <>
        {thread.status === 'running' ? (
          <span
            className="debate-spark-dot w-1.5 h-1.5 rounded-full bg-[var(--debate-butter-accent)] shrink-0"
            aria-hidden="true"
          />
        ) : null}
        <DiscussionIcon className="w-3.5 h-3.5 text-[var(--debate-muted)] shrink-0" />
      </>
    );
  }
  if (isExecution) {
    return (
      <>
        {showPulseDot ? (
          <span
            data-testid={`thread-pulse-dot-${thread.id}`}
            aria-hidden="true"
            className="debate-spark-dot w-1.5 h-1.5 rounded-full bg-[var(--debate-butter-accent)] shrink-0"
          />
        ) : null}
        <ExecutionThreadIcon thread={thread} />
      </>
    );
  }
  if (section === 'recent' && thread.unread) {
    return <span className="w-1.5 h-1.5 rounded-full bg-[var(--link)] shrink-0" aria-hidden="true" />;
  }
  return null;
}

export function ThreadLeadingMarks({
  thread,
  section,
  isBranchChild,
  isLastSibling,
  isExecution,
  showPulseDot,
}: {
  readonly thread: ThreadSummary;
  readonly section: ThreadSection;
  readonly isBranchChild: boolean;
  readonly isLastSibling: boolean;
  readonly isExecution: boolean;
  readonly showPulseDot: boolean;
}): ReactElement | null {
  if (isBranchChild) {
    return (
      <BranchChildMarks
        thread={thread}
        section={section}
        isLastSibling={isLastSibling}
        isExecution={isExecution}
        showPulseDot={showPulseDot}
      />
    );
  }
  return (
    <RootThreadMarks thread={thread} section={section} isExecution={isExecution} showPulseDot={showPulseDot} />
  );
}

const ACTION_BUTTON_BASE = 'p-1 rounded-lg shrink-0 transition-colors duration-150';

export function ThreadRowActionButtons({
  thread,
  section,
  onToggleFavoriteThread,
  onStartRename,
  onDeleteThread,
  onStopThread,
}: {
  readonly thread: ThreadSummary;
  readonly section: ThreadSection;
  readonly onToggleFavoriteThread?: ((thread: ThreadSummary) => void) | undefined;
  readonly onStartRename?: (() => void) | undefined;
  readonly onDeleteThread?: ((thread: ThreadSummary) => void) | undefined;
  readonly onStopThread?: ((thread: ThreadSummary) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const isFavorite = thread.favorite === true;
  const canStop = onStopThread !== undefined && thread.status === 'running' && thread.kind === 'discussion';
  const favoriteTone = isFavorite
    ? 'text-[var(--warning)] hover:bg-[var(--card)]'
    : 'text-[var(--muted-foreground)] hover:bg-[var(--card)] hover:text-[var(--warning)]';
  return (
    <div className="flex items-center gap-0.5 shrink-0 w-0 overflow-hidden opacity-0 group-hover:w-auto group-hover:overflow-visible group-hover:opacity-100 group-focus-within:w-auto group-focus-within:overflow-visible group-focus-within:opacity-100 transition-opacity duration-150">
      {canStop ? (
        <button
          type="button"
          data-testid={`stop-${section}-thread-${thread.id}`}
          aria-label={t('sidebar.records.stop')}
          title={t('sidebar.records.stop')}
          onClick={() => {
            onStopThread(thread);
          }}
          className={`${ACTION_BUTTON_BASE} text-[var(--muted-foreground)] hover:bg-[var(--warning-soft)] hover:text-[var(--warning)]`}
        >
          <StopSquareIcon className="w-3.5 h-3.5" />
        </button>
      ) : null}
      {onToggleFavoriteThread !== undefined ? (
        <button
          type="button"
          data-testid={`favorite-${section}-thread-${thread.id}`}
          aria-label={t('threads.favorite')}
          aria-pressed={isFavorite}
          title={t('threads.favorite')}
          onClick={() => {
            onToggleFavoriteThread(thread);
          }}
          className={`${ACTION_BUTTON_BASE} ${favoriteTone}`}
        >
          <StarIcon className="w-3.5 h-3.5" filled={isFavorite} />
        </button>
      ) : null}
      {onStartRename !== undefined ? (
        <button
          type="button"
          data-testid={`rename-${section}-thread-${thread.id}`}
          aria-label={t('threads.rename')}
          title={t('threads.rename')}
          onClick={onStartRename}
          className={`${ACTION_BUTTON_BASE} text-[var(--muted-foreground)] hover:bg-[var(--card)] hover:text-[var(--foreground)]`}
        >
          <EditPencilIcon className="w-3.5 h-3.5" />
        </button>
      ) : null}
      {onDeleteThread !== undefined ? (
        <button
          type="button"
          data-testid={`delete-${section}-thread-${thread.id}`}
          aria-label={t('threads.delete')}
          title={t('threads.delete')}
          onClick={() => {
            onDeleteThread(thread);
          }}
          className={`${ACTION_BUTTON_BASE} text-[var(--muted-foreground)] hover:bg-[var(--error-soft)] hover:text-[var(--error)]`}
        >
          <TrashIcon className="w-3.5 h-3.5" />
        </button>
      ) : null}
    </div>
  );
}
