import { useState, type ReactElement, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { parseProfileRevision } from '../../../shared/ids';
import type { UpdateProfileConfigRequest } from '../../api/types';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_FOCUS_RING } from '../../styles/twTokens';
import type { AgentProfileView } from '../types/uiModels';
import {
  CUSTOM_PERSONA_SKILL_OPTION,
  isValidPersonaSkillId,
  normalizePersonaSkillId,
  type PersonaSkillOptionGroups,
} from './personaSkillOptions';
import { PersonaSkillSelectField } from './PersonaSkillSelectField';

export interface ProfilePersonaInlineEditorProps {
  readonly profile: AgentProfileView;
  readonly skillGroups: PersonaSkillOptionGroups;
  readonly onSave: (profileId: string, req: UpdateProfileConfigRequest) => void | Promise<void>;
  readonly onCancel: () => void;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Inline 1-click Mission Persona selector for updating an existing Agent Profile's bound skill. */
export function ProfilePersonaInlineEditor({
  profile,
  skillGroups,
  onSave,
  onCancel,
}: ProfilePersonaInlineEditorProps): ReactElement {
  const { t } = useTranslation();
  const initialSkillId = normalizePersonaSkillId(profile.personaSkillId) ?? '';
  const [selection, setSelection] = useState(initialSkillId);
  const [customSkillId, setCustomSkillId] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (saving) return;
    const raw = selection === CUSTOM_PERSONA_SKILL_OPTION ? customSkillId : selection;
    const nextSkillId = normalizePersonaSkillId(raw);
    if (nextSkillId !== null && !isValidPersonaSkillId(nextSkillId)) {
      setSaveError(t('admin.profiles.personaSkillInvalid'));
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await onSave(profile.profileId, {
        expectedRevision: parseProfileRevision(profile.revision),
        displayName: profile.displayName,
        preferredModel: profile.preferredModel,
        preferredReasoning: profile.preferredReasoning,
        baseCapabilities: profile.baseCapabilities,
        executionPreference: profile.executionPreference ?? null,
        personaSkillId: nextSkillId,
      });
      onCancel();
    } catch (error: unknown) {
      setSaveError(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      data-testid={`profile-persona-editor-${profile.profileId}`}
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
      className="space-y-2 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-2.5"
    >
      <PersonaSkillSelectField
        id={`profile-persona-edit-${profile.profileId}`}
        testId={`profile-persona-edit-select-${profile.profileId}`}
        customInputTestId={`profile-persona-edit-custom-${profile.profileId}`}
        ariaLabel={t('admin.profiles.editPersonaAria', { name: profile.displayName })}
        emptyOptionLabel={t('admin.profiles.personaSkillUnset')}
        groups={skillGroups}
        selection={selection}
        customSkillId={customSkillId}
        disabled={saving}
        allowCustomFallback={true}
        onSelectionChange={(value) => {
          setSelection(value);
          setSaveError(null);
        }}
        onCustomSkillIdChange={(value) => {
          setCustomSkillId(value);
          setSaveError(null);
        }}
      />

      {saveError !== null ? (
        <div
          role="alert"
          className="px-2.5 py-1.5 rounded-lg border border-[var(--error)]/30 bg-[var(--error-soft)] text-[11px] text-[var(--error)]"
        >
          {saveError}
        </div>
      ) : null}

      <div className="flex items-center justify-end gap-1.5">
        <button
          type="button"
          disabled={saving}
          onClick={onCancel}
          className={`${TW_BTN_SECONDARY} cursor-pointer ${TW_FOCUS_RING}`}
        >
          {t('common.cancel')}
        </button>
        <button
          type="submit"
          disabled={saving}
          data-testid={`save-profile-persona-${profile.profileId}`}
          className={`${TW_BTN_PRIMARY} cursor-pointer ${TW_FOCUS_RING}`}
        >
          {saving ? t('admin.profiles.savingPersona') : t('admin.profiles.savePersona')}
        </button>
      </div>
    </form>
  );
}
