import { useMemo, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  findBenchmarkModelByIdOrName,
  formatNativeEffectTitle,
  useModelCatalog,
  type ModelProviderFamilyTab,
} from '../../config/modelCatalog';
import type { AgentProfileView } from '../types/uiModels';
import {
  collectResolvableProfileOptions,
  findMatchingProfile,
} from './discussionSeatProfileBinding';
import {
  applyPersonaBindingToToml,
  readPersonaBindingFromToml,
  type PersonaBindingMode,
  type PersonaTomlBindingState,
} from './personaTomlBindingHelpers';

const PROVIDER_DISPLAY_LABELS: Readonly<Record<ModelProviderFamilyTab, string>> = {
  codex: 'Codex',
  agy: 'AGY',
  claude: 'Claude',
};

export interface PersonaDefaultModelBindingControlProps {
  readonly tomlContent: string;
  readonly profiles: readonly AgentProfileView[];
  readonly disabled: boolean;
  readonly onChangeToml: (nextToml: string) => void;
}

/**
 * Visual `기본 모델 연결 (선택)` panel inside Persona Settings Workbench that syncs
 * `default_profile` or `default_provider`/`default_model`/`default_effect` directly into the TOML draft.
 */
export function PersonaDefaultModelBindingControl({
  tomlContent,
  profiles,
  disabled,
  onChangeToml,
}: PersonaDefaultModelBindingControlProps): ReactElement {
  const { t } = useTranslation();
  const modelCatalog = useModelCatalog();
  const currentBinding = useMemo(
    () => readPersonaBindingFromToml(tomlContent, modelCatalog),
    [tomlContent, modelCatalog],
  );
  const profileOptions = useMemo(() => collectResolvableProfileOptions(profiles), [profiles]);
  const matchedProfile = useMemo(
    () => findMatchingProfile(profiles, currentBinding.profileRef),
    [profiles, currentBinding.profileRef],
  );
  const selectedModel =
    findBenchmarkModelByIdOrName(currentBinding.modelId, currentBinding.provider, modelCatalog) ??
    modelCatalog.defaultModel;

  const updateBinding = (next: PersonaTomlBindingState): void => {
    onChangeToml(applyPersonaBindingToToml(tomlContent, next));
  };

  const handleSelectMode = (mode: PersonaBindingMode): void => {
    if (mode === 'none') {
      updateBinding({ ...currentBinding, mode: 'none', profileRef: '' });
      return;
    }
    if (mode === 'profile') {
      const firstProfileRef =
        matchedProfile?.stableName ??
        (currentBinding.profileRef.length > 0
          ? currentBinding.profileRef
          : (profileOptions[0]?.profile.stableName ?? profileOptions[0]?.profile.profileId ?? ''));
      updateBinding({ ...currentBinding, mode: 'profile', profileRef: firstProfileRef });
      return;
    }
    if (selectedModel === null) {
      return;
    }
    updateBinding({
      mode: 'model',
      profileRef: '',
      provider: selectedModel.provider,
      modelId: selectedModel.id,
      effect: selectedModel.effects.includes(currentBinding.effect)
        ? currentBinding.effect
        : selectedModel.defaultEffect,
    });
  };

  const activeProfileSelectValue =
    matchedProfile !== undefined
      ? matchedProfile.stableName
      : currentBinding.profileRef;

  return (
    <div
      data-testid="persona-default-model-binding"
      className="space-y-2.5 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/50 p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-[var(--foreground)]">
            {t('discussionSetup.personaBinding.title')}
          </div>
          <p className="text-[11px] text-[var(--muted-foreground)]">
            {t('discussionSetup.personaBinding.description')}
          </p>
        </div>

        <div
          role="group"
          aria-label={t('discussionSetup.personaBinding.modeAria')}
          data-testid="persona-default-binding-mode"
          className="inline-flex rounded-lg border border-[var(--card-border)] bg-[var(--background)] p-0.5"
        >
          {(
            [
              { id: 'none', label: t('discussionSetup.personaBinding.none') },
              { id: 'profile', label: t('discussionSetup.personaBinding.fromProfile') },
              { id: 'model', label: t('discussionSetup.personaBinding.direct') },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              disabled={disabled}
              aria-pressed={currentBinding.mode === tab.id}
              data-testid={`persona-binding-mode-${tab.id}`}
              onClick={() => {
                handleSelectMode(tab.id);
              }}
              className={`cursor-pointer rounded-lg px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                currentBinding.mode === tab.id
                  ? 'bg-[var(--card)] text-[var(--foreground)] shadow-2xs'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {currentBinding.mode === 'profile' ? (
        profileOptions.length === 0 && activeProfileSelectValue.length === 0 ? (
          <p className="text-[11px] text-[var(--muted-foreground)]">
            {t('discussionSetup.personaBinding.noProfiles')}
          </p>
        ) : (
          <select
            aria-label={t('discussionSetup.personaBinding.profileAria')}
            data-testid="persona-default-profile-select"
            disabled={disabled}
            value={activeProfileSelectValue}
            onChange={(event) => {
              updateBinding({
                ...currentBinding,
                mode: 'profile',
                profileRef: event.target.value,
              });
            }}
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:border-[var(--link)] focus:outline-none disabled:opacity-50"
          >
            <option value="">{t('discussionSetup.personaBinding.profilePlaceholder')}</option>
            {matchedProfile === undefined && currentBinding.profileRef.length > 0 ? (
              <option value={currentBinding.profileRef}>
                {t('discussionSetup.personaBinding.tomlValue', { ref: currentBinding.profileRef })}
              </option>
            ) : null}
            {profileOptions.map((opt) => (
              <option key={opt.profile.profileId} value={opt.profile.stableName}>
                {`${opt.profile.displayName} · ${opt.model.displayName} (${formatNativeEffectTitle(opt.effect)})`}
              </option>
            ))}
          </select>
        )
      ) : null}

      {currentBinding.mode === 'model' ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">
              {t('discussionSetup.personaBinding.model')}
            </span>
            <select
              aria-label={t('discussionSetup.personaBinding.modelAria')}
              data-testid="persona-default-model-select"
              disabled={disabled || selectedModel === null}
              value={selectedModel?.id ?? currentBinding.modelId}
              onChange={(event) => {
                const picked = modelCatalog.modelsById.get(event.target.value);
                if (picked === undefined) {
                  return;
                }
                updateBinding({
                  mode: 'model',
                  profileRef: '',
                  provider: picked.provider,
                  modelId: picked.id,
                  effect: picked.defaultEffect,
                });
              }}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:border-[var(--link)] focus:outline-none disabled:opacity-50"
            >
              {modelCatalog.models.map((item) => {
                const providerSuffix = PROVIDER_DISPLAY_LABELS[item.provider];
                const optionLabel = item.displayName.includes(`(${providerSuffix})`)
                  ? item.displayName
                  : `${item.displayName} (${providerSuffix})`;
                return (
                  <option key={item.id} value={item.id}>
                    {optionLabel}
                  </option>
                );
              })}
            </select>
          </label>

          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">
              {t('discussionSetup.personaBinding.effort')}
            </span>
            <select
              aria-label={t('discussionSetup.personaBinding.effortAria')}
              data-testid="persona-default-effect-select"
              disabled={disabled || selectedModel === null}
              value={currentBinding.effect}
              onChange={(event) => {
                if (selectedModel === null) {
                  return;
                }
                updateBinding({
                  mode: 'model',
                  profileRef: '',
                  provider: selectedModel.provider,
                  modelId: selectedModel.id,
                  effect: event.target.value,
                });
              }}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:border-[var(--link)] focus:outline-none disabled:opacity-50"
            >
              {(selectedModel?.effects ?? []).map((eff) => (
                <option key={eff} value={eff}>
                  {formatNativeEffectTitle(eff)}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}
    </div>
  );
}
