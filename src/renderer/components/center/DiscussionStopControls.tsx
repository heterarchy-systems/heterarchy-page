import type { ReactElement } from 'react';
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
  return (
    <>
      <span
        data-testid="discussion-elapsed-badge"
        className="inline-flex items-center gap-1 font-mono text-xs font-medium text-[var(--muted-foreground)] tabular-nums"
      >
        <ScheduledIcon className="size-3.5 text-[var(--muted-foreground)]" />
        <span>전체 {totalElapsedLabel}</span>
      </span>

      <button
        type="button"
        data-testid="discussion-stop-button"
        disabled={stopBusy}
        aria-busy={stopBusy}
        onClick={onStopDiscussion}
        className={`inline-flex items-center gap-1.5 rounded-full bg-[var(--danger-pill-bg)] px-3 py-1 text-xs font-semibold text-[var(--danger-pill-fg)] transition-colors duration-150 ${
          stopBusy
            ? 'cursor-not-allowed opacity-70'
            : 'cursor-pointer hover:bg-[var(--danger-pill-bg-hover)]'
        }`}
      >
        <StopSquareIcon className="size-3.5" />
        <span>{stopBusy ? '중지 중...' : '토론 중지'}</span>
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
