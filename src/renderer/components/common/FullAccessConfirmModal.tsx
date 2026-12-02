import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation();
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
              {t('fullAccess.title')}
            </h3>
          </div>
          <span className="px-2 py-0.5 rounded-lg bg-[var(--full-access-purple-soft)] font-mono text-[11px] font-semibold text-[var(--full-access-purple)]">
            {badgeLabel}
          </span>
        </div>

        <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
          {t('fullAccess.intro', { provider: providerLabel })}
        </p>

        <div className={TW_MODAL_GROUP_LIST}>
          <div className="flex items-start gap-3 py-2.5">
            <CodexFolderAccessIcon className="w-6 h-6 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-bold text-[var(--foreground)]">{t('fullAccess.filesTitle')}</div>
              <div className="text-xs text-[var(--muted-foreground)] leading-snug">
                {t('fullAccess.filesBody')}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3 py-2.5">
            <CodexTerminalAccessIcon className="w-6 h-6 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-bold text-[var(--foreground)]">{t('fullAccess.terminalTitle')}</div>
              <div className="text-xs text-[var(--muted-foreground)] leading-snug">
                {t('fullAccess.terminalBody')}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3 py-2.5">
            <CodexInternetAccessIcon className="w-6 h-6 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-bold text-[var(--foreground)]">{t('fullAccess.internetTitle')}</div>
              <div className="text-xs text-[var(--muted-foreground)] leading-snug">
                {t('fullAccess.internetBody')}
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
          {t('fullAccess.risks')} <span className="text-[var(--link)] font-medium">{t('fullAccess.learnMore')}</span>
        </p>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            data-testid={`${testIdPrefix}-reject-btn`}
            onClick={onCancel}
            className={TW_BTN_CANCEL_PILL}
          >
            {t('fullAccess.cancel')}
          </button>
          <button
            type="button"
            data-testid={`${testIdPrefix}-approve-btn`}
            onClick={onConfirm}
            className={TW_BTN_DANGER_CONFIRM_PILL}
          >
            <CodexWarningTriangleIcon className="w-3.5 h-3.5 shrink-0" />
            <span>{t('fullAccess.confirm')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
