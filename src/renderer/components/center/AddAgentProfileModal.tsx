import {
  useMemo,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type SubmitEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { CreateProfileRequest } from '../../api/types';
import { isRetiredBenchmarkModelId, useModelCatalog } from '../../config/modelCatalog';
import { CloseIcon } from '../icons/MonolineIcons';
import type { WorkspaceSkillView } from '../types/uiModels';
import {
  TW_BTN_PRIMARY,
  TW_BTN_SECONDARY,
  TW_FOCUS_RING,
  TW_INPUT,
  TW_MODAL_BACKDROP,
  TW_MODAL_SURFACE,
} from '../../styles/twTokens';
import {
  CUSTOM_MODEL_OPTION,
  STANDARD_REASONING_TIERS,
  groupCatalogModelsByProvider,
  resolveModelReasoningState,
} from './agentProfileModelOptions';
import {
  CUSTOM_PERSONA_SKILL_OPTION,
  buildPersonaSkillOptionGroups,
  isValidPersonaSkillId,
  normalizePersonaSkillId,
} from './personaSkillOptions';
import { PersonaSkillSelectField } from './PersonaSkillSelectField';
import { ProfileModelReasoningFields } from './ProfileModelReasoningFields';

interface AddAgentProfileModalProps {
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly onSubmit: (req: CreateProfileRequest) => void | Promise<void>;
  readonly onClose: () => void;
}

const INPUT_CLASS = `${TW_INPUT} focus:border-[var(--link)] ${TW_FOCUS_RING}`;

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface CreateProfileDraft {
  readonly displayName: string;
  readonly stableName: string;
  readonly hasCatalogModels: boolean;
  readonly modelSelection: string;
  readonly customModelId: string;
  readonly effectiveReasoning: string;
  readonly capabilities: string;
  readonly personaSkillSelection: string;
  readonly customPersonaSkillId: string;
}

function buildCreateProfileSubmission(
  draft: CreateProfileDraft,
  t: TFunction,
): { readonly ok: true; readonly request: CreateProfileRequest } | { readonly ok: false; readonly error: string } {
  const trimmedPreferred =
    !draft.hasCatalogModels || draft.modelSelection === CUSTOM_MODEL_OPTION
      ? draft.customModelId.trim()
      : draft.modelSelection.trim();
  if (trimmedPreferred.length > 0 && isRetiredBenchmarkModelId(trimmedPreferred)) {
    return { ok: false, error: t('admin.profiles.retiredModel', { model: trimmedPreferred }) };
  }
  const rawPersona =
    draft.personaSkillSelection === CUSTOM_PERSONA_SKILL_OPTION
      ? draft.customPersonaSkillId
      : draft.personaSkillSelection;
  const personaSkillId = normalizePersonaSkillId(rawPersona);
  if (personaSkillId !== null && !isValidPersonaSkillId(personaSkillId)) {
    return { ok: false, error: t('admin.profiles.personaSkillInvalid') };
  }
  const trimmedReasoning = draft.effectiveReasoning.trim();
  return {
    ok: true,
    request: {
      stableName: draft.stableName.trim(),
      displayName: draft.displayName.trim(),
      preferredModel: trimmedPreferred.length > 0 ? trimmedPreferred : null,
      preferredReasoning: trimmedReasoning.length > 0 ? trimmedReasoning : null,
      baseCapabilities: draft.capabilities
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item.length > 0),
      personaSkillId,
    },
  };
}

/** Modal dialog for creating an Agent Profile backed by the active model catalog. */
export function AddAgentProfileModal({
  availableSkills = [],
  onSubmit,
  onClose,
}: AddAgentProfileModalProps): ReactElement {
  const { t } = useTranslation();
  const catalog = useModelCatalog();
  const [displayName, setDisplayName] = useState('');
  const [stableName, setStableName] = useState('');
  const [stableNameEdited, setStableNameEdited] = useState(false);
  const [modelSelection, setModelSelection] = useState('');
  const [customModelId, setCustomModelId] = useState('');
  const [preferredReasoning, setPreferredReasoning] = useState('');
  const [capabilities, setCapabilities] = useState('');
  const [personaSkillSelection, setPersonaSkillSelection] = useState('');
  const [customPersonaSkillId, setCustomPersonaSkillId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const groupedModels = useMemo(
    () => groupCatalogModelsByProvider(catalog.models),
    [catalog.models],
  );
  const skillGroups = useMemo(
    () => buildPersonaSkillOptionGroups(availableSkills),
    [availableSkills],
  );
  const { hasCatalogModels, reasoningOptions, effectiveReasoning } = resolveModelReasoningState(
    catalog,
    modelSelection,
    preferredReasoning,
  );
  const canSubmit = displayName.trim().length > 0 && stableName.trim().length > 0 && !isSubmitting;

  const handleModelSelectionChange = (nextValue: string): void => {
    setModelSelection(nextValue);
    setSubmitError(null);
    if (nextValue.length === 0) {
      setPreferredReasoning('');
      return;
    }
    if (nextValue === CUSTOM_MODEL_OPTION) {
      if (preferredReasoning.length > 0 && !STANDARD_REASONING_TIERS.includes(preferredReasoning)) {
        setPreferredReasoning('');
      }
      return;
    }
    const picked = catalog.modelsById.get(nextValue);
    if (picked !== undefined) {
      setPreferredReasoning(picked.defaultEffect);
    }
  };

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }
    const built = buildCreateProfileSubmission(
      {
        displayName,
        stableName,
        hasCatalogModels,
        modelSelection,
        customModelId,
        effectiveReasoning,
        capabilities,
        personaSkillSelection,
        customPersonaSkillId,
      },
      t,
    );
    if (!built.ok) {
      setSubmitError(built.error);
      return;
    }
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmit(built.request);
      onClose();
    } catch (error: unknown) {
      setSubmitError(errorText(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className={TW_MODAL_BACKDROP}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'Escape' && !isSubmitting) {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label={t('admin.profiles.addAgent')}
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        className={TW_MODAL_SURFACE}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">
            {t('admin.profiles.addAgent')}
          </h3>
          <button
            type="button"
            aria-label={t('admin.profiles.closeForm')}
            onClick={onClose}
            disabled={isSubmitting}
            className={`p-1 rounded-lg hover:bg-[var(--secondary)] text-[var(--muted-foreground)] disabled:opacity-45 cursor-pointer ${TW_FOCUS_RING}`}
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="profile-display-name"
            className="text-xs font-medium text-[var(--foreground)]"
          >
            {t('admin.profiles.displayName')}
          </label>
          <input
            id="profile-display-name"
            type="text"
            value={displayName}
            onChange={(event) => {
              setDisplayName(event.target.value);
              if (!stableNameEdited) {
                setStableName(slugify(event.target.value));
              }
            }}
            placeholder={t('admin.profiles.displayNamePlaceholder')}
            className={INPUT_CLASS}
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor="profile-stable-name"
            className="text-xs font-medium text-[var(--foreground)]"
          >
            {t('admin.profiles.stableName')}
          </label>
          <input
            id="profile-stable-name"
            type="text"
            value={stableName}
            onChange={(event) => {
              setStableName(event.target.value);
              setStableNameEdited(true);
            }}
            placeholder="sol-verifier"
            className={`${INPUT_CLASS} font-mono`}
          />
        </div>

        <ProfileModelReasoningFields
          catalog={catalog}
          groupedModels={groupedModels}
          modelSelection={modelSelection}
          customModelId={customModelId}
          effectiveReasoning={effectiveReasoning}
          reasoningOptions={reasoningOptions}
          onModelSelectionChange={handleModelSelectionChange}
          onCustomModelIdChange={(value) => {
            setCustomModelId(value);
            setSubmitError(null);
          }}
          onReasoningChange={setPreferredReasoning}
        />

        <PersonaSkillSelectField
          id="profile-persona-skill-select"
          testId="profile-persona-skill-select"
          customInputTestId="profile-persona-skill-custom-input"
          label={t('admin.profiles.personaSkill')}
          emptyOptionLabel={t('admin.profiles.personaSkillUnset')}
          groups={skillGroups}
          selection={personaSkillSelection}
          customSkillId={customPersonaSkillId}
          disabled={isSubmitting}
          allowCustomFallback={true}
          onSelectionChange={(value) => {
            setPersonaSkillSelection(value);
            setSubmitError(null);
          }}
          onCustomSkillIdChange={(value) => {
            setCustomPersonaSkillId(value);
            setSubmitError(null);
          }}
        />

        <div className="space-y-1">
          <label
            htmlFor="profile-capabilities"
            className="text-xs font-medium text-[var(--foreground)]"
          >
            {t('admin.profiles.capabilities')}
          </label>
          <input
            id="profile-capabilities"
            type="text"
            value={capabilities}
            onChange={(event) => {
              setCapabilities(event.target.value);
            }}
            placeholder="read-only, contract-audit"
            className={`${INPUT_CLASS} font-mono`}
          />
        </div>

        {submitError !== null ? (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] text-xs text-[var(--error)]"
          >
            {submitError}
          </div>
        ) : null}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className={`${TW_BTN_SECONDARY} cursor-pointer ${TW_FOCUS_RING}`}
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className={`${TW_BTN_PRIMARY} px-3.5 cursor-pointer ${TW_FOCUS_RING}`}
          >
            {isSubmitting ? t('admin.profiles.adding') : t('admin.profiles.register')}
          </button>
        </div>
      </form>
    </div>
  );
}
