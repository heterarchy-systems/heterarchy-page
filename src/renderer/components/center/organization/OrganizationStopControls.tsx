import type { KeyboardEvent, ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  TW_BTN_CANCEL_PILL,
  TW_BTN_DANGER_CONFIRM_PILL,
  TW_FOCUS_RING,
  TW_MODAL_BACKDROP,
  TW_MODAL_SURFACE,
} from '../../../styles/twTokens';
import { AlertIcon, CheckIcon, CloseIcon, StopSquareIcon } from '../../icons/MonolineIcons';
import type { OrganizationStopFeedback } from './useOrganizationLiveSync';

/** Compact monoline Stop square icon button rendered on active running team rows in the directory tree. */
export function TreeStopTeamButton({
  teamId,
  teamName,
  busy = false,
  onStop,
}: {
  readonly teamId: string;
  readonly teamName: string;
  readonly busy?: boolean | undefined;
  readonly onStop: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      data-testid={`org-tree-stop-team-${teamId}`}
      disabled={busy}
      aria-busy={busy}
      title="팀 작업 중지"
      aria-label={`${teamName} 팀 작업 중지`}
      onClick={(event) => {
        event.stopPropagation();
        onStop();
      }}
      className={`p-1 shrink-0 rounded-lg text-[var(--error)] hover:bg-[var(--error-soft)] disabled:opacity-45 transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
    >
      <StopSquareIcon className="w-3.5 h-3.5" />
    </button>
  );
}

/** Crisp danger stop button placed beside `DAG 실행` inside a Team Folder header when a run is open. */
export function FolderStopTeamButton({
  teamId,
  busy = false,
  onStop,
}: {
  readonly teamId: string;
  readonly busy?: boolean | undefined;
  readonly onStop: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      data-testid={`org-stop-team-${teamId}`}
      disabled={busy}
      aria-busy={busy}
      onClick={onStop}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--error)]/40 bg-[var(--error-soft)] text-xs font-semibold text-[var(--error)] hover:bg-[var(--danger-pill-bg)] disabled:opacity-45 transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
    >
      <StopSquareIcon className="w-3.5 h-3.5 shrink-0" />
      <span>{busy ? '중지 중...' : '팀 작업 중지'}</span>
    </button>
  );
}

/** Organization-wide emergency stop button (`조직 전체 중지`). */
export function OrganizationStopAllButton({
  highlighted,
  busy = false,
  onClick,
}: {
  readonly highlighted: boolean;
  readonly busy?: boolean | undefined;
  readonly onClick: () => void;
}): ReactElement {
  const toneClass = highlighted
    ? 'border-[var(--error)]/45 bg-[var(--danger-pill-bg)] text-[var(--danger-pill-fg)] hover:bg-[var(--danger-pill-bg-hover)] shadow-xs'
    : 'border-[var(--card-border)] bg-[var(--card)] text-[var(--error)] hover:border-[var(--error)]/40 hover:bg-[var(--error-soft)]';
  return (
    <button
      type="button"
      data-testid="org-stop-all-btn"
      disabled={busy}
      aria-busy={busy}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold disabled:opacity-45 transition-colors duration-150 cursor-pointer ${toneClass} ${TW_FOCUS_RING}`}
    >
      <StopSquareIcon className="w-3.5 h-3.5 shrink-0" />
      <span>{busy ? '중지 중...' : '조직 전체 중지'}</span>
    </button>
  );
}

/** Confirmation dialog for stopping all active team runs and scheduled jobs across the organization. */
export function OrganizationStopAllDialog({
  organizationName,
  targetRunCount,
  targetScheduleCount,
  busy,
  errorMessage,
  onCancel,
  onConfirm,
}: {
  readonly organizationName: string;
  readonly targetRunCount: number;
  readonly targetScheduleCount: number;
  readonly busy: boolean;
  readonly errorMessage?: string | null | undefined;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      className={TW_MODAL_BACKDROP}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'Escape' && !busy) onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={`${organizationName} 조직 전체 중지`}
        className={TW_MODAL_SURFACE}
      >
        <div className="flex items-center gap-2">
          <StopSquareIcon className="w-4 h-4 shrink-0 text-[var(--error)]" />
          <h3 className="text-sm font-semibold text-[var(--foreground)]">조직 전체 중지</h3>
        </div>

        <div className="space-y-2 text-xs leading-relaxed">
          <p className="text-[var(--foreground)]">
            진행 중인 모든 팀 작업과 자동 스케줄을 즉시 중지합니다
          </p>
          <p className="text-[var(--muted-foreground)]">
            대상 조직: {organizationName} · 실행 중인 모든 팀 DAG가 중단되고 예약 스케줄은 일시정지됩니다.
          </p>
          <p className="text-[var(--muted-foreground)]">
            {t('organization.stop.targets', {
              runs: targetRunCount,
              schedules: targetScheduleCount,
            })}
          </p>
        </div>

        {errorMessage !== null && errorMessage !== undefined ? (
          <p role="alert" className="text-xs text-[var(--error)]">
            {errorMessage}
          </p>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className={TW_BTN_CANCEL_PILL}
          >
            취소
          </button>
          <button
            type="button"
            data-testid="org-confirm-stop-all-btn"
            disabled={busy || targetRunCount + targetScheduleCount === 0}
            onClick={onConfirm}
            className={TW_BTN_DANGER_CONFIRM_PILL}
          >
            <StopSquareIcon className="w-3.5 h-3.5" />
            <span>{busy ? '중지 중...' : '전체 중지 확인'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/** Inline dismissible feedback banner shown after a team stop or organization-wide stop action. */
export function OrganizationStopFeedbackBanner({
  feedback,
  onDismiss,
}: {
  readonly feedback: OrganizationStopFeedback | null;
  readonly onDismiss: () => void;
}): ReactElement | null {
  if (feedback === null) return null;
  const isError = feedback.tone === 'error';
  const toneClass = isError
    ? 'border-[var(--error)]/30 bg-[var(--error-soft)] text-[var(--error)]'
    : 'border-[var(--success)]/30 bg-[var(--success-soft)] text-[var(--success)]';
  return (
    <div
      role={isError ? 'alert' : 'status'}
      data-testid="org-stop-feedback-banner"
      className={`flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl border text-xs font-medium ${toneClass}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {isError ? (
          <AlertIcon className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <CheckIcon className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className="truncate">{feedback.message}</span>
      </div>
      <button
        type="button"
        aria-label="알림 닫기"
        onClick={onDismiss}
        className={`p-0.5 rounded-lg opacity-75 hover:opacity-100 cursor-pointer ${TW_FOCUS_RING}`}
      >
        <CloseIcon className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
