import { useMemo, useState, type ReactElement, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { TEAM_ROLE_LABEL_MAX_CHARS } from '../../api/nativeOrganizationWire';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_FIELD_LABEL, TW_INPUT } from '../../styles/twTokens';
import { PlusIcon } from '../icons/MonolineIcons';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';
import { OrganizationModelPill } from './organization/OrganizationModelPill';
import { resolveProfileModelBadge } from './organization/organizationModelBadges';
import { normalizedRoleLabel, roleLabelValid } from './organizationLedgerUi';
import {
  buildPersonaSkillOptionGroups,
  normalizePersonaSkillId,
} from './personaSkillOptions';
import { PersonaSkillOptionGroupsMarkup } from './PersonaSkillSelectField';

export interface TeamMemberAddFormProps {
  readonly teamId: string;
  /** Profiles that may join (already filtered for Orchestrator, home team and agent limit). */
  readonly candidates: readonly AgentProfileView[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly busy: boolean;
  readonly onSubmit: (input: {
    readonly profileId: string;
    readonly role: string | null;
    readonly personaSkillId: string | null;
  }) => void;
  readonly onCancel: () => void;
}

export function TeamMemberAddForm({
  teamId,
  candidates,
  availableSkills = [],
  busy,
  onSubmit,
  onCancel,
}: TeamMemberAddFormProps): ReactElement {
  const { t } = useTranslation();
  const [profileId, setProfileId] = useState('');
  const [role, setRole] = useState('');
  const [personaSkillId, setPersonaSkillId] = useState('');
  const skillGroups = useMemo(
    () => buildPersonaSkillOptionGroups(availableSkills),
    [availableSkills],
  );
  const selectedProfile = candidates.find((p) => p.profileId === profileId);
  const profilePersona = normalizePersonaSkillId(selectedProfile?.personaSkillId);
  const defaultPersonaLabel =
    profilePersona !== null
      ? t('organization.teamBuilder.personaProfileDefault', { skillId: profilePersona })
      : t('organization.teamBuilder.personaUnset');
  const roleOk = roleLabelValid(role.trim());
  const canSubmit = !busy && roleOk && selectedProfile !== undefined;

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!canSubmit) return;
    onSubmit({
      profileId,
      role: normalizedRoleLabel(role),
      personaSkillId: normalizePersonaSkillId(personaSkillId),
    });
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
            setPersonaSkillId('');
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
        {selectedProfile !== undefined ? (
          <div className="pt-1 flex flex-wrap items-center gap-1.5">
            <OrganizationModelPill badge={resolveProfileModelBadge(selectedProfile)} />
          </div>
        ) : candidates.length > 0 ? (
          <div className="pt-1 flex flex-wrap items-center gap-1.5">
            {candidates.slice(0, 6).map((profile) => (
              <button
                key={profile.profileId}
                type="button"
                disabled={busy}
                onClick={() => {
                  setProfileId(profile.profileId);
                  setPersonaSkillId('');
                }}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-[var(--card-border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[11px] text-[var(--foreground)] transition-colors duration-150 cursor-pointer"
              >
                <span className="font-medium truncate max-w-[120px]">{profile.displayName}</span>
                <OrganizationModelPill badge={resolveProfileModelBadge(profile)} />
              </button>
            ))}
          </div>
        ) : null}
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
      <div className="sm:col-span-2 space-y-1">
        <label htmlFor={`org-add-member-persona-${teamId}`} className={TW_FIELD_LABEL}>
          {t('organization.team.personaLabel')}
        </label>
        <select
          id={`org-add-member-persona-${teamId}`}
          data-testid={`org-add-member-persona-${teamId}`}
          value={personaSkillId}
          disabled={busy}
          onChange={(event) => {
            setPersonaSkillId(event.target.value);
          }}
          className={`${TW_INPUT} cursor-pointer`}
        >
          <option value="">{defaultPersonaLabel}</option>
          <PersonaSkillOptionGroupsMarkup groups={skillGroups} retainedSkillId={personaSkillId} />
        </select>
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
