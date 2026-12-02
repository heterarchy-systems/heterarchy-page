import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertIcon, ScheduledIcon, StopSquareIcon } from '../icons/MonolineIcons';

export interface DiscussionStopControlsProps {
  readonly totalElapsedLabel: string;
  readonly stopBusy?: boolean | undefined;
  readonly onStopDiscussion: () => void;
}

/**
 * Sticky-header running elapsed badge + idempotent `■ 토론 중지` control with `중지 중...` feedback.
 */
export function DiscussionStopControls({
  totalElapsedLabel,
  stopBusy = false,
  onStopDiscussion,
}: DiscussionStopControlsProps): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      <span
        data-testid="discussion-elapsed-badge"
        className="inline-flex items-center gap-1 text-xs text-[var(--muted-foreground)] tabular-nums"
      >
        <ScheduledIcon className="size-3.5 text-[var(--muted-foreground)]" />
        <span>{t('discussionRoom.stop.elapsedTotal', { elapsed: totalElapsedLabel })}</span>
      </span>

      <button
        type="button"
        data-testid="discussion-stop-button"
        disabled={stopBusy}
        aria-busy={stopBusy}
        onClick={onStopDiscussion}
        className={`inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-2 text-xs font-medium text-[var(--foreground)] transition-colors duration-150 ${
          stopBusy
            ? 'cursor-not-allowed opacity-60'
            : 'cursor-pointer hover:border-[var(--error)]/40 hover:bg-[var(--error-soft)] hover:text-[var(--error)]'
        }`}
      >
        <StopSquareIcon className="size-3.5 text-[var(--error)]" />
        <span>{t(stopBusy ? 'discussionRoom.stop.stopping' : 'discussionRoom.stop.stop')}</span>
      </button>
    </>
  );
}

/**
 * Visible inline alert banner surfaced when stopping a running discussion fails over network/gateway.
 */
export function DiscussionStopErrorBanner({
  message,
}: {
  readonly message?: string | null | undefined;
}): ReactElement | null {
  if (message === undefined || message === null || message.trim().length === 0) {
    return null;
  }
  return (
    <div
      role="alert"
      data-testid="discussion-stop-error-banner"
      className="flex items-center gap-2 border-b border-[var(--error)]/30 bg-[var(--error-soft)] px-3 py-1.5 text-xs font-medium text-[var(--error)] sm:px-5"
    >
      <AlertIcon className="size-3.5 shrink-0 text-[var(--error)]" />
      <span className="min-w-0 break-words">{message}</span>
    </div>
  );
}
