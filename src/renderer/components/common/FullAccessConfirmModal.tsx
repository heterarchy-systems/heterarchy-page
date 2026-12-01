import type { ReactElement } from 'react';
import {
  TW_BTN_CANCEL_PILL,
  TW_BTN_DANGER_CONFIRM_PILL,
  TW_MODAL_BACKDROP,
  TW_MODAL_GROUP_LIST,
  TW_MODAL_SURFACE,
} from '../../styles/twTokens';

/** Codex Warning Triangle SVG icon used in "전체 액세스를 켤까요?" title and "확인" pill button. */
export function CodexWarningTriangleIcon({
  className = 'w-4 h-4',
}: {
  readonly className?: string;
}): ReactElement {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      className={className}
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8.68 3.35 2.38 14.5a1.5 1.5 0 0 0 1.31 2.25h12.62a1.5 1.5 0 0 0 1.31-2.25L11.32 3.35a1.5 1.5 0 0 0-2.64 0Z" />
      <path d="M10 7.75v3.75" />
      <circle cx="10" cy="14" r="0.65" fill="currentColor" stroke="none" />
    </svg>
  );
}

function CodexFolderAccessIcon({
  className = 'w-6 h-6',
}: {
  readonly className?: string;
}): ReactElement {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M3 6.75A2.25 2.25 0 0 1 5.25 4.5h4.1c.6 0 1.17.24 1.59.66l1.34 1.34h6.47A2.25 2.25 0 0 1 21 8.75v8.5a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 17.25v-10.5Z"
        fill="#3b9eff"
      />
      <path
        d="M3 9.25h18v8a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 17.25v-8Z"
        fill="#5fb2ff"
      />
    </svg>
  );
}

function CodexTerminalAccessIcon({
  className = 'w-6 h-6',
}: {
  readonly className?: string;
}): ReactElement {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="4.5" fill="#3a3a3c" />
      <path
        d="M7.5 9.5 10.5 12l-3 2.5M12.25 14.5h4.25"
        stroke="#ffffff"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CodexInternetAccessIcon({
  className = 'w-6 h-6',
}: {
  readonly className?: string;
}): ReactElement {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" fill="#38bdf8" fillOpacity="0.18" stroke="#38bdf8" strokeWidth="1.65" />
      <ellipse cx="12" cy="12" rx="3.8" ry="8.5" stroke="#38bdf8" strokeWidth="1.5" />
      <path d="M4 9.25h16M4 14.75h16" stroke="#38bdf8" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export interface FullAccessConfirmModalProps {
  readonly open: boolean;
  readonly badgeLabel: string;
  readonly providerLabel: string;
  readonly testIdPrefix?: string | undefined;
  readonly titleId?: string | undefined;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}

/**
 * Shared Codex-benchmarked "전체 액세스를 켤까요?" confirmation dialog used across
 * FloatingComposer, Discussion Handoff, DAG Studio, and Swarm Studio.
 */
export function FullAccessConfirmModal({
  open,
  badgeLabel,
  providerLabel,
  testIdPrefix = 'ultra-access',
  titleId = 'codex-full-access-modal-title',
  onCancel,
  onConfirm,
}: FullAccessConfirmModalProps): ReactElement | null {
  if (!open) {
    return null;
  }

  return (
    <div
      data-testid={`${testIdPrefix}-warning-backdrop`}
      className={TW_MODAL_BACKDROP}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid={`${testIdPrefix}-warning`}
        className={TW_MODAL_SURFACE}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CodexWarningTriangleIcon className="w-5 h-5 shrink-0 text-[var(--foreground)]" />
            <h3
              id={titleId}
              className="text-base font-bold tracking-tight text-[var(--foreground)]"
            >
              전체 액세스를 켤까요?
            </h3>
          </div>
          <span className="px-2 py-0.5 rounded-lg bg-[var(--full-access-purple-soft)] font-mono text-[11px] font-semibold text-[var(--full-access-purple)]">
            {badgeLabel}
          </span>
        </div>

        <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
          {providerLabel}는 사용자의 허가 없이 이 컴퓨터 어디서나 명령을 실행하고 인터넷을 사용하며
          파일을 만들고 편집할 수 있습니다. 여기에는 다음이 포함되지만 이에 국한되지 않습니다.
        </p>

        <div className={TW_MODAL_GROUP_LIST}>
          <div className="flex items-start gap-3 py-2.5">
            <CodexFolderAccessIcon className="w-6 h-6 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-bold text-[var(--foreground)]">파일 및 폴더</div>
              <div className="text-xs text-[var(--muted-foreground)] leading-snug">
                이 컴퓨터의 모든 위치에서 파일을 읽고, 작성하고, 수정하고, 업로드하거나 삭제합니다
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3 py-2.5">
            <CodexTerminalAccessIcon className="w-6 h-6 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-bold text-[var(--foreground)]">터미널 명령어</div>
              <div className="text-xs text-[var(--muted-foreground)] leading-snug">
                명령을 실행하고, 소프트웨어를 설치하고, 시스템 설정을 변경합니다
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3 py-2.5">
            <CodexInternetAccessIcon className="w-6 h-6 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-bold text-[var(--foreground)]">인터넷 및 연결된 앱</div>
              <div className="text-xs text-[var(--muted-foreground)] leading-snug">
                웹사이트에 액세스하고, 데이터를 보내고, 활성화된 플러그인을 사용합니다
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
          이 경우 민감한 데이터의 손실 또는 노출, 프롬프트 인젝션 같은 위험이 따릅니다. 이 기능을 끌
          수 있습니다. <span className="text-[var(--link)] font-medium">자세히 알아보기</span>
        </p>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            data-testid={`${testIdPrefix}-reject-btn`}
            onClick={onCancel}
            className={TW_BTN_CANCEL_PILL}
          >
            취소
          </button>
          <button
            type="button"
            data-testid={`${testIdPrefix}-approve-btn`}
            onClick={onConfirm}
            className={TW_BTN_DANGER_CONFIRM_PILL}
          >
            <CodexWarningTriangleIcon className="w-3.5 h-3.5 shrink-0" />
            <span>확인</span>
          </button>
        </div>
      </div>
    </div>
  );
}
