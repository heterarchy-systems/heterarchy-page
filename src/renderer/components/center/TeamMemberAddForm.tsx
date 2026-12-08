import { useState, type ReactElement, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { TEAM_ROLE_LABEL_MAX_CHARS } from '../../api/nativeOrganizationWire';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_FIELD_LABEL, TW_INPUT } from '../../styles/twTokens';
import { PlusIcon } from '../icons/MonolineIcons';
import type { AgentProfileView } from '../types/uiModels';
import { normalizedRoleLabel, roleLabelValid } from './organizationLedgerUi';

export interface TeamMemberAddFormProps {
  readonly teamId: string;
  /** Profiles that may join (already filtered for Orchestrator, home team and agent limit). */
  readonly candidates: readonly AgentProfileView[];
  readonly busy: boolean;
  readonly onSubmit: (input: { readonly profileId: string; readonly role: string | null }) => void;
  readonly onCancel: () => void;
}

export function TeamMemberAddForm({
  teamId,
  candidates,
  busy,
  onSubmit,
  onCancel,
}: TeamMemberAddFormProps): ReactElement {
  const { t } = useTranslation();
  const [profileId, setProfileId] = useState('');
  const [role, setRole] = useState('');
  const roleOk = roleLabelValid(role.trim());
  const canSubmit = !busy && roleOk && candidates.some((p) => p.profileId === profileId);

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!canSubmit) return;
    onSubmit({ profileId, role: normalizedRoleLabel(role) });
  };

  return (
    <form
      data-testid={`org-team-add-member-${teamId}`}
      onSubmit={handleSubmit}
      className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3.5"
    >
      <div className="space-y-1">
        <label htmlFor={`org-add-member-profile-${teamId}`} className={TW_FIELD_LABEL}>
          {t('organization.team.memberLabel')}
        </label>
        <select
          id={`org-add-member-profile-${teamId}`}
          value={profileId}
          disabled={busy}
          onChange={(event) => {
            setProfileId(event.target.value);
          }}
          className={TW_INPUT}
        >
          <option value="">{t('organization.team.chooseMember')}</option>
          {candidates.map((profile) => (
            <option key={profile.profileId} value={profile.profileId}>
              {profile.displayName}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor={`org-add-member-role-${teamId}`} className={TW_FIELD_LABEL}>
          {t('organization.team.roleLabel')}
        </label>
        <input
          id={`org-add-member-role-${teamId}`}
          type="text"
          value={role}
          disabled={busy}
          aria-invalid={!roleOk}
          onChange={(event) => {
            setRole(event.target.value);
          }}
          placeholder={t('organization.team.rolePlaceholder')}
          className={TW_INPUT}
        />
        {!roleOk ? (
          <p className="text-[11px] text-[var(--error)]">
            {t('organization.teamBuilder.roleInvalid', { max: TEAM_ROLE_LABEL_MAX_CHARS })}
          </p>
        ) : null}
      </div>
      <div className="sm:col-span-2 flex items-center justify-end gap-2">
        <button type="button" disabled={busy} onClick={onCancel} className={TW_BTN_SECONDARY}>
          <span>{t('common.cancel')}</span>
        </button>
        <button type="submit" disabled={!canSubmit} className={TW_BTN_PRIMARY}>
          <PlusIcon className="w-3.5 h-3.5" />
          <span>{t('organization.team.addMember')}</span>
        </button>
      </div>
    </form>
  );
}
