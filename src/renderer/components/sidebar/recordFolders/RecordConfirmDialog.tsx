import type { KeyboardEvent, ReactElement } from 'react';
import {
  TW_BTN_CANCEL_PILL,
  TW_BTN_DANGER_CONFIRM_PILL,
  TW_MODAL_BACKDROP,
  TW_MODAL_SURFACE,
} from '../../../styles/twTokens';
import { TrashIcon } from '../../icons/MonolineIcons';

export interface RecordConfirmAction {
  readonly label: string;
  readonly testId: string;
  readonly tone: 'danger' | 'neutral';
  readonly onSelect: () => void;
}

/** Confirmation dialog for destructive record and folder actions. */
export function RecordConfirmDialog(props: {
  readonly title: string;
  readonly description: string;
  readonly cancelLabel: string;
  readonly actions: readonly RecordConfirmAction[];
  readonly onCancel: () => void;
}): ReactElement {
  return (
    <div
      className={TW_MODAL_BACKDROP}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'Escape') props.onCancel();
      }}
    >
      <div role="alertdialog" aria-modal="true" aria-label={props.title} className={TW_MODAL_SURFACE}>
        <div className="flex items-center gap-2">
          <TrashIcon className="w-4 h-4 shrink-0 text-[var(--error)]" />
          <h3 className="text-sm font-semibold text-[var(--foreground)]">{props.title}</h3>
        </div>
        <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">{props.description}</p>
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button type="button" autoFocus onClick={props.onCancel} className={TW_BTN_CANCEL_PILL}>
            {props.cancelLabel}
          </button>
          {props.actions.map((action) => (
            <button
              key={action.testId}
              type="button"
              data-testid={action.testId}
              onClick={action.onSelect}
              className={action.tone === 'danger' ? TW_BTN_DANGER_CONFIRM_PILL : TW_BTN_CANCEL_PILL}
            >
              {action.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
