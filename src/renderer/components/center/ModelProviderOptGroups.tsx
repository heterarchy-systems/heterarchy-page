import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CUSTOM_MODEL_OPTION,
  formatCatalogModelOptionLabel,
  type ProviderModelGroup,
} from './agentProfileModelOptions';

/** Shared `<optgroup>` option renderer for catalog models grouped by CLI provider. */
export function ModelProviderOptGroups({
  groups,
}: {
  readonly groups: readonly ProviderModelGroup[];
}): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      <option value="">{t('admin.profiles.defaultModelAuto')}</option>
      {groups.map((group) => (
        <optgroup key={group.provider} label={group.label}>
          {group.models.map((model) => (
            <option key={model.id} value={model.id}>
              {formatCatalogModelOptionLabel(model)}
            </option>
          ))}
        </optgroup>
      ))}
      <option value={CUSTOM_MODEL_OPTION}>{t('admin.profiles.customModelOption')}</option>
    </>
  );
}
