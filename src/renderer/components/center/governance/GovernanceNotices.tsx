import type { TFunction } from 'i18next';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertIcon } from '../../icons/MonolineIcons';
import { describeGovernanceError } from './governanceErrors';
import type { GovernanceReads } from './useGovernanceReads';

const DETAIL_FAILED_KEYS = {
  motion: 'organizationGovernance.view.motionLoadFailed',
  selection: 'organizationGovernance.view.selectionLoadFailed',
} as const;

function ErrorNotice({ text }: { readonly text: string }): ReactElement {
  return (
    <div role="alert" className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]">
      <AlertIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
      <span>{text}</span>
    </div>
  );
}

/** A governance view's read failures, that it changed meanwhile, that it is loading, and why it is read-only. */
export function GovernanceNotices({ reads, describeLoadFailure, changedText, note }: {
  readonly reads: Pick<GovernanceReads<unknown, unknown, unknown>, 'state' | 'failure' | 'detailFailures' | 'changed' | 'loading'>;
  /** The notice for a failed read of the whole view. */
  readonly describeLoadFailure: (t: TFunction, cause: unknown) => string;
  /** Said after a command found the governance had moved on. */
  readonly changedText: string;
  /** Why nothing can be changed here, or null. */
  readonly note: string | null;
}): ReactElement {
  const { t } = useTranslation();
  const { failure, detailFailures, changed, loading, state } = reads;
  return (
    <>
      {failure !== null ? (
        <ErrorNotice text={describeLoadFailure(t, failure.cause)} />
      ) : null}
      {detailFailures.map((item) => (
        <ErrorNotice key={item.kind} text={t(DETAIL_FAILED_KEYS[item.kind], { reason: describeGovernanceError(t, item.cause) })} />
      ))}
      {changed ? (
        <p role="status" data-testid="governance-changed" className="px-3.5 py-2.5 rounded-xl bg-[var(--secondary)] text-xs text-[var(--foreground)]">
          {changedText}
        </p>
      ) : null}
      {state === null && loading ? <p className="text-xs text-[var(--muted-foreground)]">{t('organizationGovernance.view.loading')}</p> : null}
      {note !== null ? <p className="text-xs text-[var(--muted-foreground)]">{note}</p> : null}
    </>
  );
}
