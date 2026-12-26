import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { parseProfileRevision } from '../../../shared/ids';
import type { UpdateProfileConfigRequest } from '../../api/types';
import { isRetiredBenchmarkModelId, type ModelCatalogSnapshot } from '../../config/modelCatalog';
import type { AgentProfileView } from '../types/uiModels';
import {
  CUSTOM_MODEL_OPTION,
  STANDARD_REASONING_TIERS,
  buildUpdatedExecutionPreference,
  groupCatalogModelsByProvider,
  resolveEditedModelAndReasoning,
  resolveInitialProfileModelDraft,
  resolveModelReasoningState,
  type ProviderModelGroup,
} from './agentProfileModelOptions';
import { normalizePersonaSkillId } from './personaSkillOptions';
import { describeError } from '../../api/gatewayErrors';

export interface ProfileModelDraftState {
  readonly groupedModels: readonly ProviderModelGroup[];
  readonly hasCatalogModels: boolean;
  readonly modelSelection: string;
  readonly customModelId: string;
  readonly effectiveReasoning: string;
  readonly reasoningOptions: readonly string[];
  readonly saving: boolean;
  readonly saveError: string | null;
  readonly setCustomModelId: (value: string) => void;
  readonly setPreferredReasoning: (value: string) => void;
  readonly setSaveError: (value: string | null) => void;
  readonly handleModelChange: (nextValue: string) => void;
  readonly submitModelDraft: (params: {
    readonly personaSkillId: string | null;
    readonly onSave: (profileId: string, req: UpdateProfileConfigRequest) => void | Promise<void>;
    readonly onSaved: () => void;
  }) => Promise<void>;
}

/** Shared model/reasoning draft state and validated submit flow for inline profile editors. */
export function useProfileModelDraft(
  profile: AgentProfileView,
  catalog: ModelCatalogSnapshot,
): ProfileModelDraftState {
  const { t } = useTranslation();
  const initialDraft = useMemo(
    () => resolveInitialProfileModelDraft(profile, catalog),
    [profile, catalog],
  );
  const [modelSelection, setModelSelection] = useState(initialDraft.modelSelection);
  const [customModelId, setCustomModelId] = useState(initialDraft.customModelId);
  const [preferredReasoning, setPreferredReasoningState] = useState(initialDraft.preferredReasoning);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const groupedModels = useMemo(
    () => groupCatalogModelsByProvider(catalog.models),
    [catalog.models],
  );
  const { hasCatalogModels, reasoningOptions, effectiveReasoning } = resolveModelReasoningState(
    catalog,
    modelSelection,
    preferredReasoning,
  );

  const handleModelChange = (nextValue: string): void => {
    setModelSelection(nextValue);
    setSaveError(null);
    if (nextValue.length === 0) {
      setPreferredReasoningState('');
      return;
    }
    if (nextValue === CUSTOM_MODEL_OPTION) {
      if (preferredReasoning.length > 0 && !STANDARD_REASONING_TIERS.includes(preferredReasoning)) {
        setPreferredReasoningState('');
      }
      return;
    }
    const picked = catalog.modelsById.get(nextValue);
    if (picked !== undefined) {
      setPreferredReasoningState(picked.defaultEffect);
    }
  };

  const submitModelDraft = async (params: {
    readonly personaSkillId: string | null;
    readonly onSave: (profileId: string, req: UpdateProfileConfigRequest) => void | Promise<void>;
    readonly onSaved: () => void;
  }): Promise<void> => {
    if (saving) return;
    const edited = resolveEditedModelAndReasoning({
      hasCatalogModels,
      modelSelection,
      customModelId,
      effectiveReasoning,
    });
    const prevModel = (
      profile.executionPreference?.preferredModel ??
      profile.preferredModel ??
      ''
    ).trim();
    if (
      edited.preferredModel !== null &&
      edited.preferredModel !== prevModel &&
      isRetiredBenchmarkModelId(edited.preferredModel)
    ) {
      setSaveError(t('admin.profiles.retiredModel', { model: edited.preferredModel }));
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await params.onSave(profile.profileId, {
        expectedRevision: parseProfileRevision(profile.revision),
        displayName: profile.displayName,
        preferredModel: edited.preferredModel,
        preferredReasoning: edited.preferredReasoning,
        baseCapabilities: profile.baseCapabilities,
        executionPreference: buildUpdatedExecutionPreference(
          profile,
          edited.preferredModel,
          edited.preferredReasoning,
          catalog,
        ),
        personaSkillId: normalizePersonaSkillId(params.personaSkillId),
      });
      params.onSaved();
    } catch (error: unknown) {
      setSaveError(describeError(error));
    } finally {
      setSaving(false);
    }
  };

  return {
    groupedModels,
    hasCatalogModels,
    modelSelection,
    customModelId,
    effectiveReasoning,
    reasoningOptions,
    saving,
    saveError,
    setCustomModelId: (value: string) => {
      setCustomModelId(value);
      setSaveError(null);
    },
    setPreferredReasoning: (value: string) => {
      setPreferredReasoningState(value);
      setSaveError(null);
    },
    setSaveError,
    handleModelChange,
    submitModelDraft,
  };
}
