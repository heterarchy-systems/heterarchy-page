import * as Dialog from '@radix-ui/react-dialog';
import { useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConsoleProjectItem } from '../../api/types';
import { TW_BTN_CANCEL_PILL, TW_BTN_DANGER_CONFIRM_PILL, TW_BTN_PRIMARY, TW_INPUT } from '../../styles/twTokens';
import { TrashIcon } from '../icons/MonolineIcons';
import { describeError } from '../../api/gatewayErrors';

interface WorkspaceRemovalProps {
  readonly project: ConsoleProjectItem;
  readonly onDelete: (project: ConsoleProjectItem) => Promise<void>;
  readonly onClose: () => void;
}

export function WorkspaceRemoval({ project, onDelete, onClose }: WorkspaceRemovalProps): ReactElement {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const matches = typed.length > 0 && typed.normalize('NFC') === project.displayName.normalize('NFC');
  const submit = async (): Promise<void> => {
    if (!confirming || !matches || inFlight.current || error !== null) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await onDelete(project);
      onClose();
    } catch (failure: unknown) {
      setBusy(false);
      setError(describeError(failure, t('projects.deleteFailed')));
    }
  };
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/35" />
        <Dialog.Content className="app-no-drag fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-y-auto rounded-2xl bg-[var(--card)] p-5 text-[var(--foreground)] shadow-xl"
          onInteractOutside={(event) => { event.preventDefault(); }}>
          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-[var(--error-soft)] p-2.5 text-[var(--error)]"><TrashIcon /></span>
            <Dialog.Title className="text-base font-semibold">{t(confirming ? 'launcher.verifyTitle' : 'launcher.removeTitle')}</Dialog.Title>
          </div>
          <Dialog.Description className="text-sm leading-relaxed">{t('launcher.removeWarning')}</Dialog.Description>
          <div className="space-y-1 rounded-xl bg-[var(--secondary)] px-4 py-3">
            <p className="break-all text-sm font-semibold">{project.displayName}</p>
            <p className="break-all text-xs text-[var(--muted-foreground)]">{project.hostPath}</p>
          </div>
          <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">{t('launcher.retained')}</p>
          {confirming ? (
            <label className="block space-y-2 text-xs">
              <span className="block">{t('launcher.verifyBody')}</span>
              <input ref={(input) => { if (input !== null && typed.length === 0) input.focus(); }}
                aria-label={t('launcher.name')} value={typed} autoComplete="off" spellCheck={false}
                disabled={busy || error !== null} onChange={(event) => { setTyped(event.target.value); }}
                className={`${TW_INPUT} focus:border-[var(--link)]`} />
            </label>
          ) : null}
          {error !== null ? <p role="alert" className="text-sm text-[var(--error)]">{error}</p> : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Dialog.Close disabled={busy} className={TW_BTN_CANCEL_PILL}>{t(error === null ? 'common.cancel' : 'common.done')}</Dialog.Close>
            {confirming ? (
              <button type="button" disabled={!matches || busy || error !== null} onClick={() => { void submit(); }}
                className={`${TW_BTN_DANGER_CONFIRM_PILL} disabled:cursor-not-allowed disabled:opacity-45`}>
                {t(busy ? 'sidebar.deleting' : 'launcher.confirm')}
              </button>
            ) : (
              <button type="button" className={TW_BTN_PRIMARY} onClick={() => { setConfirming(true); }}>{t('launcher.next')}</button>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
