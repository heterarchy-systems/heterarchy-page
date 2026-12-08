import { useEffect, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  TW_BTN_CANCEL_PILL,
  TW_BTN_DANGER_CONFIRM_PILL,
  TW_MODAL_BACKDROP,
  TW_MODAL_SURFACE,
} from '../../../styles/twTokens';

const CONFIRM_PILL =
  'inline-flex items-center justify-center px-5 py-2 rounded-full bg-[var(--foreground)] text-[var(--background)] text-xs font-semibold hover:opacity-90 disabled:opacity-45 transition-opacity duration-150';

/** Confirmation whose button repeats the action's own words. Escape cancels. */
export function MissionConfirmDialog(props: {
  readonly title: string;
  readonly body: string;
  readonly confirmLabel: string;
  readonly danger?: boolean;
  readonly busy: boolean;
  readonly confirmDisabled?: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
  readonly children?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const { onCancel } = props;
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onCancel]);
  return (
    <div className={TW_MODAL_BACKDROP}>
      <div role="alertdialog" aria-modal="true" aria-label={props.title} className={TW_MODAL_SURFACE}>
        <h3 className="text-sm font-semibold text-[var(--foreground)]">{props.title}</h3>
        <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">{props.body}</p>
        {props.children}
        <div className="flex items-center justify-end gap-2">
          <button type="button" autoFocus onClick={onCancel} className={TW_BTN_CANCEL_PILL}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            disabled={props.busy || props.confirmDisabled === true}
            onClick={props.onConfirm}
            className={props.danger === true ? TW_BTN_DANGER_CONFIRM_PILL : CONFIRM_PILL}
          >
            {props.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
