import { useId, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { APPROVAL_MODE_LABEL_KEYS } from '../../api/approvalModeStorage';
import { ShieldIcon } from '../icons/MonolineIcons';
import type { ApprovalMode } from '../types/uiModels';
import { FullAccessConfirmModal } from './FullAccessConfirmModal';

export interface ApprovalModePillProps {
  readonly approvalMode?: ApprovalMode | undefined;
  readonly disabled?: boolean | undefined;
  readonly testId?: string | undefined;
  readonly modalTestIdPrefix?: string | undefined;
  readonly badgeLabel?: string | undefined;
  readonly providerLabel?: string | undefined;
  readonly onChangeApprovalMode?: ((next: ApprovalMode) => void) | undefined;
}

/**
 * Compact execution approval mode pill (`Approve for me` / `Ask for approval` / purple `Full access`)
 * with built-in "전체 액세스를 켤까요?" confirmation dialog when arming `full_access`.
 */
export function ApprovalModePill({
  approvalMode,
  disabled = false,
  testId = 'studio-approval-mode-button',
  modalTestIdPrefix = 'studio-full-access',
  badgeLabel,
  providerLabel = 'Codex / Antigravity / Claude Code',
  onChangeApprovalMode,
}: ApprovalModePillProps): ReactElement | null {
  const { t } = useTranslation();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const titleId = useId();

  if (approvalMode === undefined || onChangeApprovalMode === undefined) {
    return null;
  }

  const isFullAccess = approvalMode === 'full_access';
  const label = t(APPROVAL_MODE_LABEL_KEYS[approvalMode]);

  const handleClick = (): void => {
    if (isFullAccess) {
      onChangeApprovalMode('approve_for_me');
      return;
    }
    if (approvalMode === 'approve_for_me') {
      onChangeApprovalMode('ask_for_approval');
      return;
    }
    setConfirmOpen(true);
  };

  return (
    <>
      <button
        type="button"
        data-testid={testId}
        data-approval-mode={approvalMode}
        data-full-access={isFullAccess ? 'true' : 'false'}
        aria-label={t('approval.modeAria', { label })}
        title={t('approval.pillTitle', { label })}
        disabled={disabled}
        onClick={handleClick}
        className={
          isFullAccess
            ? 'full-access-shield-pill inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--full-access-purple-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--full-access-purple)] transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0'
            : 'inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0'
        }
      >
        <ShieldIcon
          className={
            isFullAccess
              ? 'size-3 shrink-0 text-[var(--full-access-purple)]'
              : approvalMode === 'approve_for_me'
                ? 'size-3 shrink-0 text-[var(--link)]'
                : 'size-3 shrink-0 text-[var(--muted-foreground)]'
          }
        />
        <span>{label}</span>
      </button>

      <FullAccessConfirmModal
        open={confirmOpen}
        badgeLabel={badgeLabel ?? t('fullAccess.badgeAllProviders')}
        providerLabel={providerLabel}
        testIdPrefix={modalTestIdPrefix}
        titleId={titleId}
        onCancel={() => {
          setConfirmOpen(false);
        }}
        onConfirm={() => {
          setConfirmOpen(false);
          onChangeApprovalMode('full_access');
        }}
      />
    </>
  );
}
