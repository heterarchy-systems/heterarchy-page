import type { KeyboardEvent, ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  TW_BTN_CANCEL_PILL,
  TW_BTN_DANGER_CONFIRM_PILL,
  TW_MODAL_BACKDROP,
  TW_MODAL_SURFACE,
} from '../../../styles/twTokens';
import { TrashIcon } from '../../icons/MonolineIcons';
import type { TeamDeleteModalController } from './useTeamDeleteModal';

export interface DeleteTeamDialogProps {
  readonly teamName: string;
  readonly memberCount: number;
  readonly busy: boolean;
  readonly errorMessage?: string | null | undefined;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}

export function DeleteTeamDialog({
  teamName,
  memberCount,
  busy,
  errorMessage,
  onCancel,
  onConfirm,
}: DeleteTeamDialogProps): ReactElement {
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
        aria-label={t('organization.team.deleteTitle', { name: teamName })}
        className={TW_MODAL_SURFACE}
      >
        <div className="flex items-center gap-2">
          <TrashIcon className="w-4 h-4 shrink-0 text-[var(--error)]" />
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            {t('organization.team.deleteTitle', { name: teamName })}
          </h3>
        </div>

        <div className="space-y-2 text-xs leading-relaxed">
          <p
            data-testid="org-delete-team-cascade-scope"
            className="text-[var(--foreground)]"
          >
            {t('organization.team.deleteCascadeScope', {
              name: teamName,
              count: memberCount,
              defaultValue:
                '팀 삭제 시 "{{name}}"의 조직 슬롯·팀원({{count}}명) 배정 해제뿐 아니라 이 팀과 연결된 모든 DAG 실행 기록, 토론 세션, 예약 스케줄까지 함께 일괄 삭제됩니다.',
            })}
          </p>
          <p
            data-testid="org-delete-team-preserved-scope"
            className="text-[var(--muted-foreground)]"
          >
            {t('organization.team.deleteCascadePreservedScope', {
              defaultValue: '개인 에이전트 프로필과 저장된 프리셋만 보존됩니다.',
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
            {t('common.cancel')}
          </button>
          <button
            type="button"
            data-testid="org-confirm-delete-team"
            disabled={busy}
            onClick={onConfirm}
            className={TW_BTN_DANGER_CONFIRM_PILL}
          >
            {t(busy ? 'organization.team.deleting' : 'organization.team.delete')}
          </button>
        </div>
      </div>
    </div>
  );
}

export function TeamDeleteModalHost({
  modal,
}: {
  readonly modal: TeamDeleteModalController;
}): ReactElement | null {
  if (modal.target === null) return null;
  return (
    <DeleteTeamDialog
      teamName={modal.target.team.name}
      memberCount={modal.target.members.length}
      busy={modal.busy}
      errorMessage={modal.errorMessage}
      onCancel={modal.cancel}
      onConfirm={modal.confirm}
    />
  );
}
