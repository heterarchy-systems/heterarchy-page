import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { APPROVAL_MODE_LABEL_KEYS } from '../../api/approvalModeStorage';
import type { ModelProviderFamilyTab } from '../../config/modelCatalog';
import { FullAccessConfirmModal } from '../common/FullAccessConfirmModal';
import { ShieldIcon } from '../icons/MonolineIcons';
import type { ApprovalMode } from '../types/uiModels';

export type PendingFullAccessTrigger = 'ultra' | 'shield' | null;

function resolveProviderDisplayLabel(provider: ModelProviderFamilyTab): string {
  if (provider === 'agy') {
    return 'Antigravity (AGY)';
  }
  if (provider === 'claude') {
    return 'Claude Code';
  }
  return 'Codex';
}

export interface ComposerApprovalShieldButtonProps {
  readonly approvalMode: ApprovalMode;
  readonly isUltraActive: boolean;
  readonly onClick: () => void;
}

/** Approval-mode shield trigger pill in the FloatingComposer footer. */
export function ComposerApprovalShieldButton({
  approvalMode,
  isUltraActive,
  onClick,
}: ComposerApprovalShieldButtonProps): ReactElement {
  const { t } = useTranslation();
  const isFullAccessActive = approvalMode === 'full_access';
  const shieldIconClass = isFullAccessActive
    ? 'w-3.5 h-3.5 text-[var(--full-access-purple)]'
    : approvalMode === 'approve_for_me'
      ? 'w-3.5 h-3.5 text-[var(--link)]'
      : 'w-3.5 h-3.5 text-[var(--muted-foreground)]';

  return (
    <button
      type="button"
      data-testid="approval-mode-button"
      onClick={onClick}
      aria-label={t('approval.modeAria', { label: t(APPROVAL_MODE_LABEL_KEYS[approvalMode]) })}
      data-full-access={isFullAccessActive ? 'true' : 'false'}
      data-ultra={isUltraActive ? 'true' : 'false'}
      className={
        isFullAccessActive
          ? 'full-access-shield-pill inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--full-access-purple-soft)] text-xs font-semibold text-[var(--full-access-purple)] transition-colors duration-150'
          : 'inline-flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-[var(--secondary)] hover:text-[var(--foreground)] text-xs text-[var(--muted-foreground)] transition-colors duration-150'
      }
    >
      <ShieldIcon className={shieldIconClass} />
      <span>{t(APPROVAL_MODE_LABEL_KEYS[approvalMode])}</span>
    </button>
  );
}

export interface ComposerFullAccessModalProps {
  readonly pendingTrigger: PendingFullAccessTrigger;
  readonly provider: ModelProviderFamilyTab;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}

/** Full-access confirmation modal wrapper for FloatingComposer Ultra & Shield escalations. */
export function ComposerFullAccessModal({
  pendingTrigger,
  provider,
  onCancel,
  onConfirm,
}: ComposerFullAccessModalProps): ReactElement {
  const { t } = useTranslation();
  const badgeLabel =
    pendingTrigger === 'ultra'
      ? t('fullAccess.ultraBadge')
      : t('fullAccess.badge', { provider: provider.toUpperCase() });

  return (
    <FullAccessConfirmModal
      open={pendingTrigger !== null}
      badgeLabel={badgeLabel}
      providerLabel={resolveProviderDisplayLabel(provider)}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
