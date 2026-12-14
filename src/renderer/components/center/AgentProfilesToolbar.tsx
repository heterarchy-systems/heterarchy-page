import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckIcon, ProfilesIcon } from '../icons/MonolineIcons';
import { TW_FOCUS_RING } from '../../styles/twTokens';

interface ProfileDirectoryHeaderProps {
  readonly canSelectProfiles: boolean;
  readonly selectMode: boolean;
  readonly canCreateProfile: boolean;
  readonly isLoading: boolean;
  readonly gatewayOnline: boolean;
  readonly onToggleSelectMode: () => void;
  readonly onOpenAddModal: () => void;
  readonly onRefreshProfiles: () => void;
}

interface ProfileErrorBannersProps {
  readonly errorMessage: string | null;
  readonly actionError: string | null;
  readonly canRecoverOwner: boolean;
  readonly isRecoveringOwner: boolean;
  readonly onRecoverOwner: () => void;
}

interface ProfileBulkSelectToolbarProps {
  readonly allVisibleSelected: boolean;
  readonly selectedCount: number;
  readonly isBulkRetiring: boolean;
  readonly onToggleSelectAll: () => void;
  readonly onCancel: () => void;
  readonly onBulkRetire: () => void;
}

interface ProfileEmptyStateProps {
  readonly isLoading: boolean;
  readonly gatewayOnline: boolean;
  readonly gatewayUrl: string;
}

function ErrorAlertRow({
  message,
  showRecoverButton,
  isRecoveringOwner,
  onRecoverOwner,
}: {
  readonly message: string;
  readonly showRecoverButton: boolean;
  readonly isRecoveringOwner: boolean;
  readonly onRecoverOwner: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className="px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)] flex flex-wrap items-center justify-between gap-2"
    >
      <span>{message}</span>
      {showRecoverButton ? (
        <button
          type="button"
          data-testid="inline-recover-broker-owner-btn"
          disabled={isRecoveringOwner}
          onClick={onRecoverOwner}
          className={`px-2.5 py-1 rounded-lg bg-[var(--card)] border border-[var(--error)]/35 text-[11px] font-semibold text-[var(--foreground)] hover:bg-[var(--secondary)] disabled:opacity-45 cursor-pointer ${TW_FOCUS_RING}`}
        >
          {isRecoveringOwner
            ? t('admin.profiles.recoveringOwner')
            : t('admin.profiles.recoverOwner')}
        </button>
      ) : null}
    </div>
  );
}

/** Header action bar for the Agent Profiles directory. */
export function ProfileDirectoryHeader({
  canSelectProfiles,
  selectMode,
  canCreateProfile,
  isLoading,
  gatewayOnline,
  onToggleSelectMode,
  onOpenAddModal,
  onRefreshProfiles,
}: ProfileDirectoryHeaderProps): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex items-start justify-between gap-4 pb-3 border-b border-[var(--card-border)]">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-[var(--foreground)]">
          {t('pages.profilesTitle')}
        </h2>
        <p className="text-xs text-[var(--muted-foreground)]">{t('pages.profilesSubtitle')}</p>
      </div>
      <div className="flex items-center gap-2">
        {canSelectProfiles ? (
          <button
            type="button"
            data-testid="toggle-profile-select-mode"
            aria-pressed={selectMode}
            onClick={onToggleSelectMode}
            className={
              selectMode
                ? `px-3 py-1 rounded-full bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`
                : `px-3 py-1 rounded-full border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`
            }
          >
            {selectMode ? t('pages.profilesSelectDone') : t('pages.profilesSelectMode')}
          </button>
        ) : null}
        {canCreateProfile ? (
          <button
            type="button"
            onClick={onOpenAddModal}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--foreground)] text-[var(--background)] text-xs font-medium hover:opacity-90 transition-opacity duration-150 cursor-pointer ${TW_FOCUS_RING}`}
          >
            <span>{t('pages.profilesAddAgent')}</span>
          </button>
        ) : null}
        <button
          type="button"
          onClick={onRefreshProfiles}
          disabled={isLoading || !gatewayOnline}
          className={`px-3 py-1 rounded-full border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--foreground)] disabled:opacity-45 transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
        >
          {isLoading ? t('common.loading') : t('common.refresh')}
        </button>
      </div>
    </div>
  );
}

/** Renders profile load and mutation errors with inline Broker owner recovery when applicable. */
export function ProfileErrorBanners({
  errorMessage,
  actionError,
  canRecoverOwner,
  isRecoveringOwner,
  onRecoverOwner,
}: ProfileErrorBannersProps): ReactElement | null {
  const combinedError = actionError ?? errorMessage;
  if (combinedError === null) {
    return null;
  }
  const isAuthorityConflict = combinedError.includes('Broker coordination authority');
  return (
    <>
      {errorMessage !== null ? (
        <ErrorAlertRow
          message={errorMessage}
          showRecoverButton={isAuthorityConflict && actionError === null && canRecoverOwner}
          isRecoveringOwner={isRecoveringOwner}
          onRecoverOwner={onRecoverOwner}
        />
      ) : null}
      {actionError !== null ? (
        <ErrorAlertRow
          message={actionError}
          showRecoverButton={isAuthorityConflict && canRecoverOwner}
          isRecoveringOwner={isRecoveringOwner}
          onRecoverOwner={onRecoverOwner}
        />
      ) : null}
    </>
  );
}

/** Bulk selection action bar shown while multi-select retirement mode is active. */
export function ProfileBulkSelectToolbar({
  allVisibleSelected,
  selectedCount,
  isBulkRetiring,
  onToggleSelectAll,
  onCancel,
  onBulkRetire,
}: ProfileBulkSelectToolbarProps): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-testid="profile-bulk-toolbar"
      className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={allVisibleSelected}
        data-testid="select-all-profiles-checkbox"
        onClick={onToggleSelectAll}
        className={`inline-flex items-center gap-2 font-medium text-[var(--foreground)] hover:opacity-80 cursor-pointer rounded-lg ${TW_FOCUS_RING}`}
      >
        <span
          aria-hidden="true"
          className={
            allVisibleSelected
              ? 'size-3.5 rounded border border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-foreground)] flex items-center justify-center shrink-0'
              : 'size-3.5 rounded border border-[var(--border)] bg-[var(--card)] flex items-center justify-center shrink-0'
          }
        >
          {allVisibleSelected ? <CheckIcon className="w-2.5 h-2.5" /> : null}
        </span>
        <span>{t('common.selectAll')}</span>
        <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
          {t('admin.profiles.selectedCount', { n: selectedCount })}
        </span>
      </button>
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid="cancel-profile-select-mode"
          onClick={onCancel}
          disabled={isBulkRetiring}
          className={`px-3 py-1 rounded-full border border-[var(--card-border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] disabled:opacity-45 cursor-pointer ${TW_FOCUS_RING}`}
        >
          {t('common.cancel')}
        </button>
        <button
          type="button"
          data-testid="bulk-delete-profiles-btn"
          disabled={selectedCount === 0 || isBulkRetiring}
          onClick={onBulkRetire}
          className={`px-3 py-1 rounded-full bg-[var(--danger-pill-bg)] text-[var(--danger-pill-fg)] hover:bg-[var(--danger-pill-bg-hover)] text-xs font-medium disabled:opacity-45 transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
        >
          {isBulkRetiring
            ? t('admin.profiles.deleting')
            : t('admin.profiles.deleteSelected', { n: selectedCount })}
        </button>
      </div>
    </div>
  );
}

/** Empty / offline placeholder shown when no active profiles are listed. */
export function ProfileEmptyState({
  isLoading,
  gatewayOnline,
  gatewayUrl,
}: ProfileEmptyStateProps): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-6 text-center space-y-2">
      <div className="w-9 h-9 mx-auto rounded-xl bg-[var(--secondary)] flex items-center justify-center text-[var(--muted-foreground)]">
        <ProfilesIcon className="w-4 h-4" />
      </div>
      <div className="text-sm font-medium text-[var(--foreground)]">
        {isLoading ? t('pages.profilesLoading') : t('pages.profilesEmpty')}
      </div>
      <p className="text-xs text-[var(--muted-foreground)]">
        {gatewayOnline
          ? t('pages.profilesEmptyHint')
          : t('admin.profiles.gatewayOffline', { url: gatewayUrl })}
      </p>
    </div>
  );
}
