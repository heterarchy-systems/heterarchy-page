import { useState, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertIcon,
  CheckIcon,
  CloseIcon,
  EditPencilIcon,
  StarIcon,
  TrashIcon,
} from '../icons/MonolineIcons';

export type RunListRowStatus = 'active' | 'completed' | 'failed';

export interface RunListRowProps {
  readonly testId: string;
  readonly title: string;
  readonly timeLabel: string;
  readonly status: RunListRowStatus;
  readonly selected: boolean;
  readonly favorite?: boolean | undefined;
  readonly onOpen: () => void;
  readonly onToggleFavorite?: (() => void) | undefined;
  readonly favoriteAriaLabel?: string | undefined;
  readonly onRename?: ((newTitle: string) => void) | undefined;
  readonly renameAriaLabel?: string | undefined;
  readonly onDelete?: (() => void) | undefined;
  readonly deleteAriaLabel?: string | undefined;
}

/** Single compact clickable run row: `[status icon] [★] Title ........ MM/DD HH:MM [★] [✎] [🗑]`. */
export function RunListRow({
  testId,
  title,
  timeLabel,
  status,
  selected,
  favorite = false,
  onOpen,
  onToggleFavorite,
  favoriteAriaLabel,
  onRename,
  renameAriaLabel,
  onDelete,
  deleteAriaLabel,
}: RunListRowProps): ReactElement {
  const { t } = useTranslation();
  const favoriteLabel = favoriteAriaLabel ?? t('dag.runList.toggleFavorite');
  const renameLabel = renameAriaLabel ?? t('dag.runList.rename');
  const deleteLabel = deleteAriaLabel ?? t('dag.runList.deleteItem');
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(title);

  const hasActions =
    onDelete !== undefined || onToggleFavorite !== undefined || onRename !== undefined;

  const commitRename = (): void => {
    const trimmed = draftTitle.trim();
    setIsEditing(false);
    if (trimmed.length > 0 && trimmed !== title) {
      onRename?.(trimmed);
    } else {
      setDraftTitle(title);
    }
  };

  const rowButton = (
    <button
      type="button"
      data-testid={testId}
      aria-current={selected ? 'true' : undefined}
      onClick={onOpen}
      className={
        hasActions
          ? 'flex-1 min-w-0 flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors duration-150'
          : selected
            ? 'w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl bg-[var(--secondary)] text-left transition-colors duration-150'
            : 'w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl hover:bg-[var(--secondary)] text-left transition-colors duration-150'
      }
    >
      <span className="flex items-center gap-2 min-w-0">
        {status === 'completed' ? (
          <CheckIcon className="w-3.5 h-3.5 text-[var(--success)] shrink-0" />
        ) : status === 'failed' ? (
          <AlertIcon className="w-3.5 h-3.5 text-[var(--error)] shrink-0" />
        ) : (
          <span className="w-2 h-2 rounded-full bg-[var(--link)] shrink-0" aria-hidden="true" />
        )}
        {favorite ? (
          <StarIcon className="w-3.5 h-3.5 text-[var(--warning)] shrink-0" filled={true} />
        ) : null}
        <span className="text-xs font-medium text-[var(--foreground)] truncate">{title}</span>
      </span>
      {timeLabel !== '' ? (
        <span className="font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums shrink-0">
          {timeLabel}
        </span>
      ) : null}
    </button>
  );

  if (!hasActions) {
    return rowButton;
  }

  return (
    <div
      className={
        selected
          ? 'group flex items-center gap-0.5 pr-1.5 rounded-xl bg-[var(--secondary)] transition-colors duration-150'
          : 'group flex items-center gap-0.5 pr-1.5 rounded-xl hover:bg-[var(--secondary)] transition-colors duration-150'
      }
    >
      {isEditing ? (
        <div className="flex-1 min-w-0 flex items-center gap-1 px-2 py-1">
          <input
            type="text"
            data-testid={`${testId}-rename-input`}
            aria-label={t('dag.runList.renameInput')}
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
                setDraftTitle(title);
                setIsEditing(false);
              }
            }}
            className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--card)] text-xs text-[var(--foreground)] focus:outline-none"
          />
          <button
            type="button"
            data-testid={`${testId}-rename-save`}
            aria-label={t('dag.runList.renameSave')}
            title={t('dag.runList.renameSave')}
            onClick={commitRename}
            className="p-1 rounded-lg text-[var(--success)] hover:bg-[var(--card)] shrink-0"
          >
            <CheckIcon className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid={`${testId}-rename-cancel`}
            aria-label={t('dag.runList.renameCancel')}
            title={t('dag.runList.renameCancel')}
            onClick={() => {
              setDraftTitle(title);
              setIsEditing(false);
            }}
            className="p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--card)] shrink-0"
          >
            <CloseIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <>
          {rowButton}
          {onToggleFavorite !== undefined ? (
            <button
              type="button"
              data-testid={`${testId}-favorite`}
              aria-label={favoriteLabel}
              aria-pressed={favorite}
              title={favoriteLabel}
              onClick={onToggleFavorite}
              className={
                favorite
                  ? 'p-1 rounded-lg text-[var(--warning)] hover:bg-[var(--card)] shrink-0 transition-colors duration-150'
                  : 'p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--card)] hover:text-[var(--warning)] shrink-0 transition-colors duration-150'
              }
            >
              <StarIcon className="w-3.5 h-3.5" filled={favorite} />
            </button>
          ) : null}
          {onRename !== undefined ? (
            <button
              type="button"
              data-testid={`${testId}-rename`}
              aria-label={renameLabel}
              title={renameLabel}
              onClick={() => {
                setDraftTitle(title);
                setIsEditing(true);
              }}
              className="p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--card)] hover:text-[var(--foreground)] shrink-0 transition-colors duration-150"
            >
              <EditPencilIcon className="w-3.5 h-3.5" />
            </button>
          ) : null}
          {onDelete !== undefined ? (
            <button
              type="button"
              data-testid={`${testId}-delete`}
              aria-label={deleteLabel}
              title={deleteLabel}
              onClick={onDelete}
              className="p-1 rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--error-soft)] hover:text-[var(--error)] shrink-0 transition-colors duration-150"
            >
              <TrashIcon className="w-3.5 h-3.5" />
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}

export interface RunListGroupProps {
  readonly heading: string;
  readonly children: ReactNode;
}

export function RunListGroup({ heading, children }: RunListGroupProps): ReactElement {
  return (
    <section className="space-y-1">
      <h3 className="px-2.5 font-mono text-[11px] font-semibold text-[var(--muted-foreground)]">
        {heading}
      </h3>
      <div className="space-y-0.5">{children}</div>
    </section>
  );
}
