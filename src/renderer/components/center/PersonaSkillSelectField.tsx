import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_FOCUS_RING, TW_INPUT } from '../../styles/twTokens';
import {
  CUSTOM_PERSONA_SKILL_OPTION,
  formatPersonaSkillOptionLabel,
  type PersonaSkillOptionGroups,
} from './personaSkillOptions';

const INPUT_CLASS = `${TW_INPUT} focus:border-[var(--link)] ${TW_FOCUS_RING}`;
const SELECT_CLASS = `${INPUT_CLASS} cursor-pointer`;

export interface PersonaSkillOptionGroupsMarkupProps {
  readonly groups: PersonaSkillOptionGroups;
  readonly retainedSkillId?: string | null | undefined;
}

/** Shared dynamic `<optgroup>` markup for Mission Persona (`persona-*`) and other installed skills. */
export function PersonaSkillOptionGroupsMarkup({
  groups,
  retainedSkillId,
}: PersonaSkillOptionGroupsMarkupProps): ReactElement {
  const { t } = useTranslation();
  const kept = retainedSkillId?.trim() ?? '';
  const showRetained =
    kept.length > 0 && kept !== CUSTOM_PERSONA_SKILL_OPTION && !groups.allIds.has(kept);

  return (
    <>
      {showRetained ? <option value={kept}>{kept}</option> : null}
      {groups.personaSkills.length > 0 ? (
        <optgroup label={t('admin.profiles.personaSkillGroupPersona')}>
          {groups.personaSkills.map((option) => (
            <option key={option.id} value={option.id}>
              {formatPersonaSkillOptionLabel(option)}
            </option>
          ))}
        </optgroup>
      ) : null}
      {groups.otherSkills.length > 0 ? (
        <optgroup label={t('admin.profiles.personaSkillGroupOther')}>
          {groups.otherSkills.map((option) => (
            <option key={option.id} value={option.id}>
              {formatPersonaSkillOptionLabel(option)}
            </option>
          ))}
        </optgroup>
      ) : null}
    </>
  );
}

export interface PersonaSkillSelectFieldProps {
  readonly id: string;
  readonly testId: string;
  readonly customInputTestId?: string | undefined;
  readonly label?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly emptyOptionLabel: string;
  readonly groups: PersonaSkillOptionGroups;
  readonly selection: string;
  readonly customSkillId: string;
  readonly disabled?: boolean | undefined;
  readonly allowCustomFallback?: boolean | undefined;
  readonly onSelectionChange: (value: string) => void;
  readonly onCustomSkillIdChange: (value: string) => void;
}

/** Dynamic installed-skill `<select>` field with optional fallback custom skill-ID input. */
export function PersonaSkillSelectField({
  id,
  testId,
  customInputTestId,
  label,
  ariaLabel,
  emptyOptionLabel,
  groups,
  selection,
  customSkillId,
  disabled = false,
  allowCustomFallback = false,
  onSelectionChange,
  onCustomSkillIdChange,
}: PersonaSkillSelectFieldProps): ReactElement {
  const { t } = useTranslation();
  const showCustomOption = allowCustomFallback && groups.allIds.size === 0;
  const isCustom = selection === CUSTOM_PERSONA_SKILL_OPTION;

  return (
    <div className="space-y-2">
      <div className="space-y-1">
        {label !== undefined ? (
          <label htmlFor={id} className="text-xs font-medium text-[var(--foreground)]">
            {label}
          </label>
        ) : null}
        <select
          id={id}
          data-testid={testId}
          aria-label={label === undefined ? ariaLabel : undefined}
          value={selection}
          disabled={disabled}
          onChange={(event) => {
            onSelectionChange(event.target.value);
          }}
          className={SELECT_CLASS}
        >
          <option value="">{emptyOptionLabel}</option>
          <PersonaSkillOptionGroupsMarkup groups={groups} retainedSkillId={selection} />
          {showCustomOption ? (
            <option value={CUSTOM_PERSONA_SKILL_OPTION}>
              {t('admin.profiles.personaSkillCustomOption')}
            </option>
          ) : null}
        </select>
      </div>

      {isCustom ? (
        <input
          type="text"
          data-testid={customInputTestId ?? `${testId}-custom-input`}
          aria-label={t('admin.profiles.personaSkillCustomLabel')}
          value={customSkillId}
          disabled={disabled}
          onChange={(event) => {
            onCustomSkillIdChange(event.target.value);
          }}
          placeholder={t('admin.profiles.personaSkillCustomPlaceholder')}
          className={`${INPUT_CLASS} font-mono`}
        />
      ) : null}
    </div>
  );
}
