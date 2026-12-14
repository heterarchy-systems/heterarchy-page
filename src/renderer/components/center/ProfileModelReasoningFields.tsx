import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ModelCatalogSnapshot } from '../../config/modelCatalog';
import { TW_FOCUS_RING, TW_INPUT } from '../../styles/twTokens';
import {
  CUSTOM_MODEL_OPTION,
  formatCatalogModelOptionLabel,
  formatReasoningOptionLabel,
  type ProviderModelGroup,
} from './agentProfileModelOptions';

interface ProfileModelReasoningFieldsProps {
  readonly catalog: ModelCatalogSnapshot;
  readonly groupedModels: readonly ProviderModelGroup[];
  readonly modelSelection: string;
  readonly customModelId: string;
  readonly effectiveReasoning: string;
  readonly reasoningOptions: readonly string[];
  readonly onModelSelectionChange: (value: string) => void;
  readonly onCustomModelIdChange: (value: string) => void;
  readonly onReasoningChange: (value: string) => void;
}

const INPUT_CLASS = `${TW_INPUT} focus:border-[var(--link)] ${TW_FOCUS_RING}`;
const SELECT_CLASS = `${INPUT_CLASS} cursor-pointer`;

/** Catalog-backed model and reasoning tier controls for Agent Profile creation. */
export function ProfileModelReasoningFields({
  catalog,
  groupedModels,
  modelSelection,
  customModelId,
  effectiveReasoning,
  reasoningOptions,
  onModelSelectionChange,
  onCustomModelIdChange,
  onReasoningChange,
}: ProfileModelReasoningFieldsProps): ReactElement {
  const { t } = useTranslation();

  if (catalog.models.length === 0) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label htmlFor="profile-model" className="text-xs font-medium text-[var(--foreground)]">
            {t('admin.profiles.preferredModel')}
          </label>
          <input
            id="profile-model"
            type="text"
            value={customModelId}
            onChange={(event) => {
              onCustomModelIdChange(event.target.value);
            }}
            placeholder={t('admin.profiles.preferredModelPlaceholder')}
            className={`${INPUT_CLASS} font-mono`}
          />
        </div>
        <div className="space-y-1">
          <label
            htmlFor="profile-reasoning"
            className="text-xs font-medium text-[var(--foreground)]"
          >
            {t('admin.profiles.reasoning')}
          </label>
          <input
            id="profile-reasoning"
            type="text"
            value={effectiveReasoning}
            onChange={(event) => {
              onReasoningChange(event.target.value);
            }}
            placeholder={t('admin.profiles.reasoningPlaceholder')}
            className={`${INPUT_CLASS} font-mono`}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
        <div className="sm:col-span-3 space-y-1">
          <label
            htmlFor="profile-model-select"
            className="text-xs font-medium text-[var(--foreground)]"
          >
            {t('admin.profiles.preferredModel')}
          </label>
          <select
            id="profile-model-select"
            data-testid="profile-model-select"
            value={modelSelection}
            onChange={(event) => {
              onModelSelectionChange(event.target.value);
            }}
            className={SELECT_CLASS}
          >
            <option value="">{t('admin.profiles.defaultModelAuto')}</option>
            {groupedModels.map((group) => (
              <optgroup key={group.provider} label={group.label}>
                {group.models.map((model) => (
                  <option key={model.id} value={model.id}>
                    {formatCatalogModelOptionLabel(model)}
                  </option>
                ))}
              </optgroup>
            ))}
            <option value={CUSTOM_MODEL_OPTION}>{t('admin.profiles.customModelOption')}</option>
          </select>
        </div>

        <div className="sm:col-span-2 space-y-1">
          <label
            htmlFor="profile-reasoning"
            className="text-xs font-medium text-[var(--foreground)]"
          >
            {t('admin.profiles.reasoning')}
          </label>
          <select
            id="profile-reasoning"
            data-testid="profile-reasoning-select"
            value={effectiveReasoning}
            onChange={(event) => {
              onReasoningChange(event.target.value);
            }}
            className={SELECT_CLASS}
          >
            <option value="">{t('admin.profiles.reasoningDefault')}</option>
            {reasoningOptions.map((tier) => (
              <option key={tier} value={tier}>
                {formatReasoningOptionLabel(tier, catalog)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {modelSelection === CUSTOM_MODEL_OPTION ? (
        <div className="space-y-1">
          <label htmlFor="profile-model" className="text-xs font-medium text-[var(--foreground)]">
            {t('admin.profiles.customModelLabel')}
          </label>
          <input
            id="profile-model"
            data-testid="profile-model-custom-input"
            type="text"
            value={customModelId}
            onChange={(event) => {
              onCustomModelIdChange(event.target.value);
            }}
            placeholder={t('admin.profiles.customModelPlaceholder')}
            className={`${INPUT_CLASS} font-mono`}
          />
        </div>
      ) : null}
    </div>
  );
}
