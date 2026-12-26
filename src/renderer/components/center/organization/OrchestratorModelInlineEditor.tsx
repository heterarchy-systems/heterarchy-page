import { useState, type ReactElement, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { UpdateProfileConfigRequest } from '../../../api/types';
import { useModelCatalog, type ModelCatalogSnapshot } from '../../../config/modelCatalog';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY, TW_FOCUS_RING, TW_INPUT } from '../../../styles/twTokens';
import type { AgentProfileView } from '../../types/uiModels';
import { CUSTOM_MODEL_OPTION, formatReasoningOptionLabel } from '../agentProfileModelOptions';
import { ModelProviderOptGroups } from '../ModelProviderOptGroups';
import { useProfileModelDraft } from '../useProfileModelDraft';

export interface OrchestratorModelInlineEditorProps {
  readonly profile: AgentProfileView | undefined;
  readonly orchestratorName: string;
  readonly readOnly?: boolean | undefined;
  readonly testIdPrefix?: string | undefined;
  readonly onUpdateProfile?:
    | ((profileId: string, req: UpdateProfileConfigRequest) => void | Promise<void>)
    | undefined;
}

const COMPACT_SELECT = `${TW_INPUT} h-7 py-0.5 px-2 text-xs cursor-pointer focus:border-[var(--link)] ${TW_FOCUS_RING}`;

function OrchestratorModelEditorForm({
  profile,
  catalog,
  testIdPrefix,
  onSave,
  onClose,
}: {
  readonly profile: AgentProfileView;
  readonly catalog: ModelCatalogSnapshot;
  readonly testIdPrefix: string;
  readonly onSave: (profileId: string, req: UpdateProfileConfigRequest) => void | Promise<void>;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const draft = useProfileModelDraft(profile, catalog);

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    await draft.submitModelDraft({
      personaSkillId: profile.personaSkillId ?? null,
      onSave,
      onSaved: onClose,
    });
  };

  return (
    <form
      data-testid={`${testIdPrefix}-form`}
      onSubmit={(e) => {
        void handleSubmit(e);
      }}
      className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-2 py-1"
    >
      {draft.hasCatalogModels ? (
        <select
          aria-label={t('admin.profiles.preferredModel')}
          data-testid={`${testIdPrefix}-select`}
          disabled={draft.saving}
          value={draft.modelSelection}
          onChange={(e) => { draft.handleModelChange(e.target.value); }}
          className={COMPACT_SELECT}
        >
          <ModelProviderOptGroups groups={draft.groupedModels} />
        </select>
      ) : null}
      {!draft.hasCatalogModels || draft.modelSelection === CUSTOM_MODEL_OPTION ? (
        <input
          type="text"
          aria-label={t('admin.profiles.customModelLabel')}
          data-testid={`${testIdPrefix}-custom`}
          disabled={draft.saving}
          value={draft.customModelId}
          onChange={(e) => { draft.setCustomModelId(e.target.value); }}
          placeholder={t('admin.profiles.customModelPlaceholder')}
          className={`${TW_INPUT} h-7 py-0.5 px-2 text-xs font-mono w-40 ${TW_FOCUS_RING}`}
        />
      ) : null}
      <select
        aria-label={t('admin.profiles.reasoning')}
        data-testid={`${testIdPrefix}-reasoning`}
        disabled={draft.saving || (draft.hasCatalogModels && draft.modelSelection.length === 0)}
        value={draft.effectiveReasoning}
        onChange={(e) => { draft.setPreferredReasoning(e.target.value); }}
        className={COMPACT_SELECT}
      >
        <option value="">{t('admin.profiles.reasoningDefault')}</option>
        {draft.reasoningOptions.map((tier) => (
          <option key={tier} value={tier}>
            {formatReasoningOptionLabel(tier, catalog)}
          </option>
        ))}
      </select>
      <button
        type="submit"
        disabled={draft.saving}
        data-testid={`${testIdPrefix}-save`}
        className={`${TW_BTN_PRIMARY} h-7 px-2.5 py-0.5 text-xs cursor-pointer ${TW_FOCUS_RING}`}
      >
        {draft.saving ? t('admin.profiles.savingPersona') : t('admin.profiles.savePersona')}
      </button>
      <button
        type="button"
        disabled={draft.saving}
        data-testid={`${testIdPrefix}-cancel`}
        onClick={onClose}
        className={`${TW_BTN_SECONDARY} h-7 px-2 py-0.5 text-xs cursor-pointer ${TW_FOCUS_RING}`}
      >
        {t('common.cancel')}
      </button>
      {draft.saveError !== null ? (
        <span role="alert" className="text-[11px] text-[var(--error)]">
          {draft.saveError}
        </span>
      ) : null}
    </form>
  );
}

/** Inline 1-click model and reasoning switcher for the Organization CEO Orchestrator. */
export function OrchestratorModelInlineEditor({
  profile,
  orchestratorName,
  readOnly = false,
  testIdPrefix = 'org-orchestrator-model',
  onUpdateProfile,
}: OrchestratorModelInlineEditorProps): ReactElement | null {
  const { t } = useTranslation();
  const catalog = useModelCatalog();
  const [open, setOpen] = useState(false);

  if (readOnly || profile === undefined || onUpdateProfile === undefined) {
    return null;
  }

  if (!open) {
    return (
      <button
        type="button"
        data-testid={`${testIdPrefix}-edit-btn`}
        aria-label={t('organization.leadership.editOrchestratorModelAria', {
          name: orchestratorName,
        })}
        onClick={() => { setOpen(true); }}
        className={`px-2 py-0.5 rounded-full border border-[var(--card-border)] bg-[var(--background)] text-[11px] font-medium text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors duration-150 cursor-pointer ${TW_FOCUS_RING}`}
      >
        {t('organization.leadership.editOrchestratorModel')}
      </button>
    );
  }

  return (
    <OrchestratorModelEditorForm
      profile={profile}
      catalog={catalog}
      testIdPrefix={testIdPrefix}
      onSave={onUpdateProfile}
      onClose={() => { setOpen(false); }}
    />
  );
}
