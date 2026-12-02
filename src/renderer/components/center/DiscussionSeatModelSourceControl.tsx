import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ModelAvailability } from '../../config/modelAvailability';
import {
  formatNativeEffectTitle,
  type BenchmarkModelSpec,
} from '../../config/modelCatalog';
import type { AgentProfileView } from '../types/uiModels';
import { DiscussionModelPicker } from './DiscussionModelPicker';
import { DiscussionSeatEffectEmblem } from './ModelEffectVisuals';
import {
  collectResolvableProfileOptions,
  type ResolvableProfileOption,
} from './discussionSeatProfileBinding';

export type SeatModelSourceMode = 'direct' | 'profile';

export interface DiscussionSeatModelSourceControlProps {
  readonly seatKey: string;
  readonly pickerLabel: string;
  readonly model: BenchmarkModelSpec;
  readonly selectedEffect: string;
  readonly selectedProfileId: string | null;
  readonly profiles: readonly AgentProfileView[];
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly onSelectProfile: (
    profileId: string,
    model: BenchmarkModelSpec,
    effect: string,
  ) => void;
  readonly onSelectDirectModel: (model: BenchmarkModelSpec) => void;
  readonly onSelectDirectEffect: (effect: string) => void;
}

function ProfileModeSelector({
  seatKey,
  pickerLabel,
  selectedProfileId,
  profileOptions,
  activeOption,
  model,
  selectedEffect,
  onSelectProfile,
  onSwitchToDirect,
}: {
  readonly seatKey: string;
  readonly pickerLabel: string;
  readonly selectedProfileId: string | null;
  readonly profileOptions: readonly ResolvableProfileOption[];
  readonly activeOption: ResolvableProfileOption | undefined;
  readonly model: BenchmarkModelSpec;
  readonly selectedEffect: string;
  readonly onSelectProfile: (
    profileId: string,
    model: BenchmarkModelSpec,
    effect: string,
  ) => void;
  readonly onSwitchToDirect: () => void;
}): ReactElement {
  const { t } = useTranslation();
  if (profileOptions.length === 0) {
    return (
      <div
        data-testid={`discussion-seat-profile-empty-${seatKey}`}
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[var(--card-border)] bg-[var(--sidebar)]/55 px-3 py-2 text-xs text-[var(--muted-foreground)]"
      >
        <span>{t('discussionSetup.modelSource.noProfiles')}</span>
        <button
          type="button"
          onClick={onSwitchToDirect}
          className="cursor-pointer font-medium text-[var(--link)] hover:underline"
        >
          {t('discussionSetup.modelSource.switchToDirect')}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <select
        aria-label={t('discussionSetup.modelSource.profileSelectAria', { seat: pickerLabel })}
        data-testid={`discussion-seat-profile-select-${seatKey}`}
        value={activeOption?.profile.profileId ?? ''}
        onChange={(event) => {
          const picked = profileOptions.find((opt) => opt.profile.profileId === event.target.value);
          if (picked !== undefined) {
            onSelectProfile(picked.profile.profileId, picked.model, picked.effect);
          }
        }}
        className="min-h-9 w-full rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] focus:border-[var(--link)] focus:outline-none"
      >
        <option value="">{t('discussionSetup.modelSource.profilePlaceholder')}</option>
        {profileOptions.map((opt) => {
          const isCurrent = opt.profile.profileId === selectedProfileId;
          const effectTitle = formatNativeEffectTitle(opt.effect);
          const suffix = opt.usable ? '' : t('discussionSetup.modelSource.unavailableSuffix');
          return (
            <option
              key={opt.profile.profileId}
              value={opt.profile.profileId}
              disabled={!opt.usable && !isCurrent}
            >
              {`${opt.profile.displayName} · ${opt.model.displayName} (${effectTitle})${suffix}`}
            </option>
          );
        })}
      </select>

      <div
        data-testid={`discussion-seat-profile-preview-${seatKey}`}
        className="flex items-center justify-between gap-2 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/55 px-2.5 py-1.5 text-[11px] text-[var(--muted-foreground)]"
      >
        <span className="truncate font-medium text-[var(--foreground)]">
          {activeOption !== undefined
            ? t('discussionSetup.modelSource.profileActive', { name: activeOption.profile.displayName })
            : t('discussionSetup.modelSource.profileHint')}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px]">
          <DiscussionSeatEffectEmblem
            effect={selectedEffect}
            provider={model.provider}
            modelId={model.id}
            className="size-3 shrink-0"
          />
          <span>
            {model.displayName} · {formatNativeEffectTitle(selectedEffect)}
          </span>
        </span>
      </div>
    </div>
  );
}

/**
 * Shared seat model-source control (`직접 모델 선택` | `프로파일에서 선택`) reused by
 * both Moderator and Debater setup cards.
 */
export function DiscussionSeatModelSourceControl({
  seatKey,
  pickerLabel,
  model,
  selectedEffect,
  selectedProfileId,
  profiles,
  availabilityMap,
  onSelectProfile,
  onSelectDirectModel,
  onSelectDirectEffect,
}: DiscussionSeatModelSourceControlProps): ReactElement {
  const { t } = useTranslation();
  const [sourceMode, setSourceMode] = useState<SeatModelSourceMode>(() =>
    selectedProfileId !== null ? 'profile' : 'direct',
  );
  const [lastSyncedProfileId, setLastSyncedProfileId] = useState<string | null>(selectedProfileId);

  if (selectedProfileId !== lastSyncedProfileId) {
    setLastSyncedProfileId(selectedProfileId);
    if (selectedProfileId !== null) {
      setSourceMode('profile');
    }
  }

  const profileOptions = useMemo(
    () => collectResolvableProfileOptions(profiles, availabilityMap),
    [profiles, availabilityMap],
  );
  const activeOption = useMemo(
    () =>
      selectedProfileId !== null
        ? profileOptions.find((opt) => opt.profile.profileId === selectedProfileId)
        : undefined,
    [profileOptions, selectedProfileId],
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-[var(--muted-foreground)]">{t('discussionSetup.modelSource.modeLabel')}</span>
        <div
          role="group"
          aria-label={t('discussionSetup.modelSource.modeAria', { seat: pickerLabel })}
          data-testid={`discussion-seat-model-source-${seatKey}`}
          className="inline-flex rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] p-0.5"
        >
          <button
            type="button"
            aria-pressed={sourceMode === 'direct'}
            onClick={() => {
              setSourceMode('direct');
            }}
            className={`cursor-pointer rounded-lg px-2 py-0.5 text-[11px] font-medium transition-colors ${
              sourceMode === 'direct'
                ? 'bg-[var(--card)] text-[var(--foreground)] shadow-2xs'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            {t('discussionSetup.modelSource.direct')}
          </button>
          <button
            type="button"
            aria-pressed={sourceMode === 'profile'}
            onClick={() => {
              setSourceMode('profile');
            }}
            className={`cursor-pointer rounded-lg px-2 py-0.5 text-[11px] font-medium transition-colors ${
              sourceMode === 'profile'
                ? 'bg-[var(--card)] text-[var(--foreground)] shadow-2xs'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            {t('discussionSetup.modelSource.fromProfile')}
          </button>
        </div>
      </div>

      {sourceMode === 'profile' ? (
        <ProfileModeSelector
          seatKey={seatKey}
          pickerLabel={pickerLabel}
          selectedProfileId={selectedProfileId}
          profileOptions={profileOptions}
          activeOption={activeOption}
          model={model}
          selectedEffect={selectedEffect}
          onSelectProfile={onSelectProfile}
          onSwitchToDirect={() => {
            setSourceMode('direct');
          }}
        />
      ) : (
        <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-2.5">
          <div className="min-w-0 space-y-1">
            <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">
              {t('discussionSetup.modelSource.speakingModel')}
            </span>
            <DiscussionModelPicker
              label={pickerLabel}
              model={model}
              disabled={false}
              availabilityMap={availabilityMap}
              onChange={onSelectDirectModel}
            />
          </div>

          <label className="min-w-0 space-y-1">
            <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">
              {t('discussionSetup.modelSource.effort')}
            </span>
            <select
              aria-label={t('discussionSetup.modelSource.effortAria', { seat: pickerLabel })}
              data-testid={`discussion-seat-effect-select-${seatKey}`}
              value={selectedEffect}
              onChange={(event) => {
                onSelectDirectEffect(event.target.value);
              }}
              className="min-h-9 w-full rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1.5 text-xs font-medium text-[var(--foreground)] focus:border-[var(--link)] focus:outline-none"
            >
              {model.effects.map((eff) => (
                <option key={eff} value={eff}>
                  {formatNativeEffectTitle(eff)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </div>
  );
}
