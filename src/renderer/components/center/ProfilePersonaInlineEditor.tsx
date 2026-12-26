import { useState, type ReactElement, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { UpdateProfileConfigRequest } from '../../api/types';
import { useModelCatalog, type ModelCatalogSnapshot } from '../../config/modelCatalog';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_FOCUS_RING, TW_INPUT } from '../../styles/twTokens';
import type { AgentProfileView } from '../types/uiModels';
import {
  CUSTOM_MODEL_OPTION,
  formatReasoningOptionLabel,
  type ProviderModelGroup,
} from './agentProfileModelOptions';
import {
  CUSTOM_PERSONA_SKILL_OPTION,
  isValidPersonaSkillId,
  normalizePersonaSkillId,
  type PersonaSkillOptionGroups,
} from './personaSkillOptions';
import { PersonaSkillSelectField } from './PersonaSkillSelectField';
import { ModelProviderOptGroups } from './ModelProviderOptGroups';
import { useProfileModelDraft } from './useProfileModelDraft';

export interface ProfilePersonaInlineEditorProps {
  readonly profile: AgentProfileView;
  readonly skillGroups: PersonaSkillOptionGroups;
  readonly onSave: (profileId: string, req: UpdateProfileConfigRequest) => void | Promise<void>;
  readonly onCancel: () => void;
}

const INPUT_CLASS = `${TW_INPUT} text-xs py-1.5 focus:border-[var(--link)] ${TW_FOCUS_RING}`;
const SELECT_CLASS = `${INPUT_CLASS} cursor-pointer`;

function InlineProfileModelFields(props: {
  readonly profileId: string;
  readonly catalog: ModelCatalogSnapshot;
  readonly groupedModels: readonly ProviderModelGroup[];
  readonly hasCatalogModels: boolean;
  readonly modelSelection: string;
  readonly customModelId: string;
  readonly effectiveReasoning: string;
  readonly reasoningOptions: readonly string[];
  readonly disabled: boolean;
  readonly onModelChange: (value: string) => void;
  readonly onCustomModelChange: (value: string) => void;
  readonly onReasoningChange: (value: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const modelSelectId = `profile-model-edit-${props.profileId}`;
  const reasoningSelectId = `profile-reasoning-edit-${props.profileId}`;

  if (!props.hasCatalogModels) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="space-y-1">
          <label htmlFor={modelSelectId} className="block text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('admin.profiles.preferredModel')}
          </label>
          <input
            id={modelSelectId}
            data-testid={`profile-model-edit-custom-${props.profileId}`}
            type="text"
            disabled={props.disabled}
            value={props.customModelId}
            onChange={(e) => { props.onCustomModelChange(e.target.value); }}
            placeholder={t('admin.profiles.preferredModelPlaceholder')}
            className={`${INPUT_CLASS} font-mono`}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={reasoningSelectId} className="block text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('admin.profiles.reasoning')}
          </label>
          <input
            id={reasoningSelectId}
            data-testid={`profile-reasoning-edit-select-${props.profileId}`}
            type="text"
            disabled={props.disabled}
            value={props.effectiveReasoning}
            onChange={(e) => { props.onReasoningChange(e.target.value); }}
            placeholder={t('admin.profiles.reasoningPlaceholder')}
            className={`${INPUT_CLASS} font-mono`}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
        <div className="sm:col-span-3 space-y-1">
          <label htmlFor={modelSelectId} className="block text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('admin.profiles.preferredModel')}
          </label>
          <select
            id={modelSelectId}
            data-testid={`profile-model-edit-select-${props.profileId}`}
            disabled={props.disabled}
            value={props.modelSelection}
            onChange={(e) => { props.onModelChange(e.target.value); }}
            className={SELECT_CLASS}
          >
            <ModelProviderOptGroups groups={props.groupedModels} />
          </select>
        </div>
        <div className="sm:col-span-2 space-y-1">
          <label htmlFor={reasoningSelectId} className="block text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('admin.profiles.reasoning')}
          </label>
          <select
            id={reasoningSelectId}
            data-testid={`profile-reasoning-edit-select-${props.profileId}`}
            disabled={props.disabled || props.modelSelection.length === 0}
            value={props.effectiveReasoning}
            onChange={(e) => { props.onReasoningChange(e.target.value); }}
            className={SELECT_CLASS}
          >
            <option value="">{t('admin.profiles.reasoningDefault')}</option>
            {props.reasoningOptions.map((tier) => (
              <option key={tier} value={tier}>
                {formatReasoningOptionLabel(tier, props.catalog)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {props.modelSelection === CUSTOM_MODEL_OPTION ? (
        <input
          type="text"
          aria-label={t('admin.profiles.customModelLabel')}
          data-testid={`profile-model-edit-custom-${props.profileId}`}
          disabled={props.disabled}
          value={props.customModelId}
          onChange={(e) => { props.onCustomModelChange(e.target.value); }}
          placeholder={t('admin.profiles.customModelPlaceholder')}
          className={`${INPUT_CLASS} font-mono`}
        />
      ) : null}
    </div>
  );
}

/** Inline selector for updating an existing Agent Profile's preferred model, reasoning tier, and persona skill. */
export function ProfilePersonaInlineEditor({
  profile,
  skillGroups,
  onSave,
  onCancel,
}: ProfilePersonaInlineEditorProps): ReactElement {
  const { t } = useTranslation();
  const catalog = useModelCatalog();
  const draft = useProfileModelDraft(profile, catalog);
  const initialSkillId = normalizePersonaSkillId(profile.personaSkillId) ?? '';
  const [selection, setSelection] = useState(initialSkillId);
  const [customSkillId, setCustomSkillId] = useState('');

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (draft.saving) return;
    const raw = selection === CUSTOM_PERSONA_SKILL_OPTION ? customSkillId : selection;
    const nextSkillId = normalizePersonaSkillId(raw);
    if (nextSkillId !== null && !isValidPersonaSkillId(nextSkillId)) {
      draft.setSaveError(t('admin.profiles.personaSkillInvalid'));
      return;
    }
    await draft.submitModelDraft({
      personaSkillId: nextSkillId,
      onSave,
      onSaved: onCancel,
    });
  };

  return (
    <form
      data-testid={`profile-persona-editor-${profile.profileId}`}
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
      className="space-y-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-2.5"
    >
      <InlineProfileModelFields
        profileId={profile.profileId}
        catalog={catalog}
        groupedModels={draft.groupedModels}
        hasCatalogModels={draft.hasCatalogModels}
        modelSelection={draft.modelSelection}
        customModelId={draft.customModelId}
        effectiveReasoning={draft.effectiveReasoning}
        reasoningOptions={draft.reasoningOptions}
        disabled={draft.saving}
        onModelChange={draft.handleModelChange}
        onCustomModelChange={draft.setCustomModelId}
        onReasoningChange={draft.setPreferredReasoning}
      />

      <PersonaSkillSelectField
        id={`profile-persona-edit-${profile.profileId}`}
        testId={`profile-persona-edit-select-${profile.profileId}`}
        customInputTestId={`profile-persona-edit-custom-${profile.profileId}`}
        ariaLabel={t('admin.profiles.editPersonaAria', { name: profile.displayName })}
        emptyOptionLabel={t('admin.profiles.personaSkillUnset')}
        groups={skillGroups}
        selection={selection}
        customSkillId={customSkillId}
        disabled={draft.saving}
        allowCustomFallback={true}
        onSelectionChange={(value) => {
          setSelection(value);
          draft.setSaveError(null);
        }}
        onCustomSkillIdChange={(value) => {
          setCustomSkillId(value);
          draft.setSaveError(null);
        }}
      />

      {draft.saveError !== null ? (
        <div
          role="alert"
          className="px-2.5 py-1.5 rounded-lg border border-[var(--error)]/30 bg-[var(--error-soft)] text-[11px] text-[var(--error)]"
        >
          {draft.saveError}
        </div>
      ) : null}

      <div className="flex items-center justify-end gap-1.5">
        <button
          type="button"
          disabled={draft.saving}
          onClick={onCancel}
          className={`${TW_BTN_SECONDARY} cursor-pointer ${TW_FOCUS_RING}`}
        >
          {t('common.cancel')}
        </button>
        <button
          type="submit"
          disabled={draft.saving}
          data-testid={`save-profile-persona-${profile.profileId}`}
          className={`${TW_BTN_PRIMARY} cursor-pointer ${TW_FOCUS_RING}`}
        >
          {draft.saving ? t('admin.profiles.savingPersona') : t('admin.profiles.savePersona')}
        </button>
      </div>
    </form>
  );
}
