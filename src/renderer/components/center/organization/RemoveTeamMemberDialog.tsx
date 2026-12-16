import { useEffect, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  TW_BTN_CANCEL_PILL,
  TW_BTN_DANGER_CONFIRM_PILL,
  TW_FOCUS_RING,
  TW_MODAL_BACKDROP,
  TW_MODAL_SURFACE,
} from '../../../styles/twTokens';
import { AlertIcon, UndoRotateIcon, UserMinusIcon } from '../../icons/MonolineIcons';
import { OrganizationModelPill } from './OrganizationModelPill';
import type { RemoveTeamMemberTarget } from './removeTeamMemberTarget';

export interface RemoveTeamMemberDialogProps {
  readonly teamName: string;
  readonly currentMemberCount: number;
  readonly target: RemoveTeamMemberTarget;
  readonly busy: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}

export function RemoveTeamMemberDialog({
  teamName,
  currentMemberCount,
  target,
  busy,
  onCancel,
  onConfirm,
}: RemoveTeamMemberDialogProps): ReactElement {
  const { t } = useTranslation();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onCancel]);

  const afterCount = Math.max(0, currentMemberCount - 1);
  const title = t('organization.team.removeConfirmTitle', {
    team: teamName,
    member: target.displayName,
  });

  return (
    <div className={TW_MODAL_BACKDROP}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        data-testid="org-remove-member-dialog"
        className={TW_MODAL_SURFACE}
      >
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[var(--error-soft)] text-[var(--error)] flex items-center justify-center shrink-0">
            <UserMinusIcon className="w-4 h-4" />
          </div>
          <div className="space-y-1 min-w-0">
            <h3 className="text-sm font-semibold text-[var(--foreground)]">{title}</h3>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-[var(--secondary)]/55 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[var(--foreground)]">
              {target.displayName}
            </span>
            {target.isLeader ? (
              <span className="px-2 py-0.5 rounded-full bg-[var(--warning-soft)] text-xs font-medium text-[var(--warning)]">
                {t('organization.team.leaderBadge')}
              </span>
            ) : null}
            {target.role !== null && target.role.trim().length > 0 ? (
              <span className="px-2 py-0.5 rounded-lg bg-[var(--background)]/80 text-xs text-[var(--muted-foreground)]">
                {target.role}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <OrganizationModelPill badge={target.modelBadge} />
            {target.personaSkillId !== null ? (
              <span className="px-2 py-0.5 rounded-full bg-[var(--link-soft)] font-mono text-xs font-medium text-[var(--link)]">
                {target.personaSkillId}
              </span>
            ) : null}
          </div>
        </div>

        <ul className="space-y-1.5 text-xs text-[var(--muted-foreground)] leading-relaxed">
          <li>
            {t('organization.team.removeConfirmRosterScope', {
              team: teamName,
              current: currentMemberCount,
              after: afterCount,
            })}
          </li>
          <li>{t('organization.team.removeConfirmPreservedScope')}</li>
        </ul>

        {target.isLeader ? (
          <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-[var(--warning-soft)] text-xs text-[var(--warning)]">
            <AlertIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{t('organization.team.removeConfirmLeaderWarning')}</span>
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className={`${TW_BTN_CANCEL_PILL} ${TW_FOCUS_RING}`}
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            data-testid="org-confirm-remove-member"
            disabled={busy}
            onClick={onConfirm}
            className={`${TW_BTN_DANGER_CONFIRM_PILL} inline-flex items-center gap-1.5 ${TW_FOCUS_RING}`}
          >
            <UserMinusIcon className="w-3.5 h-3.5" />
            <span>{t('organization.team.removeConfirmAction')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function RemovedMemberUndoBanner(props: {
  readonly teamName: string;
  readonly target: RemoveTeamMemberTarget;
  readonly busy: boolean;
  readonly onUndo: () => void;
  readonly onDismiss: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { target } = props;
  return (
    <div
      role="status"
      data-testid="org-removed-member-undo-banner"
      className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-[var(--secondary)]/55 text-xs"
    >
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <span className="font-medium text-[var(--foreground)]">
          {t('organization.team.removedUndoBanner', {
            team: props.teamName,
            member: target.displayName,
          })}
        </span>
        <OrganizationModelPill badge={target.modelBadge} />
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {target.profileId !== null ? (
          <button
            type="button"
            data-testid="org-undo-remove-member"
            disabled={props.busy}
            onClick={props.onUndo}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--foreground)] text-[var(--background)] font-medium hover:opacity-90 disabled:opacity-45 cursor-pointer ${TW_FOCUS_RING}`}
          >
            <UndoRotateIcon className="w-3.5 h-3.5" />
            <span>{t('organization.team.removedUndoAction')}</span>
          </button>
        ) : null}
        <button
          type="button"
          onClick={props.onDismiss}
          className={`px-2.5 py-1 rounded-full text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] cursor-pointer ${TW_FOCUS_RING}`}
        >
          {t('organization.teamBuilder.close')}
        </button>
      </div>
    </div>
  );
}
