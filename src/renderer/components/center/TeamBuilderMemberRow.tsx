import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_FOCUS_RING } from '../../styles/twTokens';
import type { AgentProfileView } from '../types/uiModels';
import { OrganizationModelPill } from './organization/OrganizationModelPill';
import { resolveProfileModelBadge } from './organization/organizationModelBadges';
import { roleLabelValid } from './organizationLedgerUi';
import {
  normalizePersonaSkillId,
  type PersonaSkillOptionGroups,
} from './personaSkillOptions';
import { PersonaSkillOptionGroupsMarkup } from './PersonaSkillSelectField';

export interface SelectedTeamMemberDraft {
  readonly role: string;
  readonly personaSkillId: string;
}

export interface TeamBuilderMemberRowProps {
  readonly profile: AgentProfileView;
  readonly draft: SelectedTeamMemberDraft | undefined;
  readonly disabled: boolean;
  readonly skillGroups: PersonaSkillOptionGroups;
  readonly onToggle: () => void;
  readonly onRoleChange: (role: string) => void;
  readonly onPersonaChange: (personaSkillId: string) => void;
}

/** Single candidate profile row in TeamBuilderForm with inline role and Mission Persona selectors. */
export function TeamBuilderMemberRow({
  profile,
  draft,
  disabled,
  skillGroups,
  onToggle,
  onRoleChange,
  onPersonaChange,
}: TeamBuilderMemberRowProps): ReactElement {
  const { t } = useTranslation();
  const profilePersona = normalizePersonaSkillId(profile.personaSkillId);
  const defaultPersonaLabel =
    profilePersona !== null
      ? t('organization.teamBuilder.personaProfileDefault', { skillId: profilePersona })
      : t('organization.teamBuilder.personaUnset');

  return (
    <li className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--card)] px-3 py-2">
      <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
        <label className="flex items-center gap-2 min-w-0 cursor-pointer">
          <input
            type="checkbox"
            className="accent-[var(--foreground)]"
            checked={draft !== undefined}
            disabled={disabled}
            aria-label={t('organization.teamBuilder.selectMember', { name: profile.displayName })}
            onChange={onToggle}
          />
          <span className="text-xs font-medium text-[var(--foreground)] truncate">
            {profile.displayName}
          </span>
        </label>
        <OrganizationModelPill badge={resolveProfileModelBadge(profile)} />
      </div>
      {draft !== undefined ? (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={draft.role}
            aria-label={t('organization.teamBuilder.roleAria', { name: profile.displayName })}
            aria-invalid={!roleLabelValid(draft.role.trim())}
            placeholder={t('organization.teamBuilder.rolePlaceholder')}
            onChange={(event) => {
              onRoleChange(event.target.value);
            }}
            className={`w-40 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)] ${TW_FOCUS_RING}`}
          />
          <select
            data-testid={`team-member-persona-${profile.profileId}`}
            aria-label={t('organization.teamBuilder.personaAria', { name: profile.displayName })}
            value={draft.personaSkillId}
            onChange={(event) => {
              onPersonaChange(event.target.value);
            }}
            className={`w-52 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs text-[var(--foreground)] cursor-pointer ${TW_FOCUS_RING}`}
          >
            <option value="">{defaultPersonaLabel}</option>
            <PersonaSkillOptionGroupsMarkup
              groups={skillGroups}
              retainedSkillId={draft.personaSkillId}
            />
          </select>
        </div>
      ) : null}
    </li>
  );
}
