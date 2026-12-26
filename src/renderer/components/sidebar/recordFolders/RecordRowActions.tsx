import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { StopSquareIcon, TrashIcon } from '../../icons/MonolineIcons';

const ACTION_BUTTON =
  'p-1 rounded-lg text-[var(--muted-foreground)] shrink-0 transition-colors duration-150 cursor-pointer';

/** Hover actions of one record row: stop while running, delete always. */
export function RecordRowActions(props: {
  readonly itemId: string;
  readonly running: boolean;
  readonly onStop?: (() => void) | undefined;
  readonly onDelete?: (() => void) | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (props.onStop === undefined && props.onDelete === undefined) return null;
  return (
    <span className="flex items-center gap-0.5 shrink-0 w-0 overflow-hidden opacity-0 group-hover:w-auto group-hover:overflow-visible group-hover:opacity-100 group-focus-within:w-auto group-focus-within:overflow-visible group-focus-within:opacity-100 transition-opacity duration-150">
      {props.running && props.onStop !== undefined ? (
        <button
          type="button"
          data-testid={`record-stop-${props.itemId}`}
          aria-label={t('sidebar.records.stop')}
          title={t('sidebar.records.stop')}
          onClick={(event) => {
            event.stopPropagation();
            props.onStop?.();
          }}
          className={`${ACTION_BUTTON} hover:bg-[var(--warning-soft)] hover:text-[var(--warning)]`}
        >
          <StopSquareIcon className="w-3.5 h-3.5" />
        </button>
      ) : null}
      {props.onDelete !== undefined ? (
        <button
          type="button"
          data-testid={`record-delete-${props.itemId}`}
          aria-label={t('sidebar.records.delete')}
          title={t('sidebar.records.delete')}
          onClick={(event) => {
            event.stopPropagation();
            props.onDelete?.();
          }}
          className={`${ACTION_BUTTON} hover:bg-[var(--error-soft)] hover:text-[var(--error)]`}
        >
          <TrashIcon className="w-3.5 h-3.5" />
        </button>
      ) : null}
    </span>
  );
}
