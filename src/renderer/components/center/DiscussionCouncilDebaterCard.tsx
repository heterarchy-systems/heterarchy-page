import { useMemo, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { DiscussionPersonaItem, SkillPackageItem } from '../../api/types';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';
import type { ModelAvailability } from '../../config/modelAvailability';
import {
  formatNativeEffectTitle,
  useModelCatalog,
  type BenchmarkModelSpec,
} from '../../config/modelCatalog';
import {
  AlertIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  ProfilesIcon,
} from '../icons/MonolineIcons';
import { DiscussionSeatModelSourceControl } from './DiscussionSeatModelSourceControl';
import { DiscussionSeatSkillTextarea } from './DiscussionSeatSkillTextarea';
import {
  DiscussionEffectCallout,
  DiscussionSeatEffectEmblem,
} from './ModelEffectVisuals';
import { resolveExtraEffectVariant, resolveMaxEffectVariant } from './modelEffectStyles';
import {
  DISCUSSION_ASSISTANT_COUNTS,
  type DiscussionAssistantCount,
  type DiscussionSeatAssistantConfig,
} from './discussionAssistantConfig';
import {
  debaterRoleToLetter,
  getSeatAccentClasses,
  seatIdToRole,
} from './discussionRoundtableSeats';

export interface DiscussionCouncilDebaterCardProps {
  readonly seatKey: string;
  readonly participantId: string;
  readonly pickerLabel: string;
  readonly displayName: string;
  readonly removable: boolean;
  readonly expanded: boolean;
  readonly isPersonaTarget: boolean;
  readonly enableWebSearch: boolean;
  readonly onToggleExpanded: () => void;
  readonly onFocusPersonaPicker: () => void;
  readonly model: BenchmarkModelSpec;
  readonly selectedEffect: string;
  readonly selectedProfileId?: string | null | undefined;
  readonly profiles?: readonly AgentProfileView[] | undefined;
  readonly personaId: string | null;
  readonly attachedSkills: readonly string[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
  readonly allPersonas: readonly DiscussionPersonaItem[];
  readonly assistantConfig: DiscussionSeatAssistantConfig;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly onRemove?: (() => void) | undefined;
  readonly onSelectProfile?:
    | ((profileId: string, model: BenchmarkModelSpec, effect: string) => void)
    | undefined;
  readonly onChangeModel: (model: BenchmarkModelSpec) => void;
  readonly onChangeEffect: (effect: string) => void;
  readonly onChangePersona: (personaId: string | null) => void;
  readonly onChangeSkills: (skills: readonly string[]) => void;
  readonly onChangeAssistantCount: (count: DiscussionAssistantCount) => void;
  readonly onChangeAssistantModel: (model: BenchmarkModelSpec) => void;
  readonly onChangeAssistantEffect: (effect: string) => void;
  readonly onChangeAssistantSkills: (skills: readonly string[]) => void;
}

const ASSISTANT_COUNT_LABEL_KEYS = {
  0: 'discussionSetup.debaterCard.assistantCount0',
  1: 'discussionSetup.debaterCard.assistantCount1',
  2: 'discussionSetup.debaterCard.assistantCount2',
  3: 'discussionSetup.debaterCard.assistantCount3',
} as const satisfies Readonly<Record<DiscussionAssistantCount, string>>;

function buildDebaterPersonaOptions(
  allPersonas: readonly DiscussionPersonaItem[],
  selectedId: string | null,
  seatKey: string,
): readonly DiscussionPersonaItem[] {
  const allowed = allPersonas.filter((item) => {
    if (item.roleScope === 'debater' || item.roleScope === 'any' || item.roleScope === seatKey) {
      return true;
    }
    return (seatKey === 'a' || seatKey === 'b') && (item.roleScope === 'a' || item.roleScope === 'b');
  });
  if (selectedId === null || allowed.some((item) => item.personaId === selectedId)) {
    return allowed;
  }
  const selected = allPersonas.find((item) => item.personaId === selectedId);
  return selected !== undefined ? [selected, ...allowed] : allowed;
}

function DebaterAssistantSection({
  seatKey,
  pickerLabel,
  enableWebSearch,
  config,
  availableSkills,
  skillPackages,
  onChangeCount,
  onChangeModel,
  onChangeEffect,
  onChangeSkills,
}: {
  readonly seatKey: string;
  readonly pickerLabel: string;
  readonly enableWebSearch: boolean;
  readonly config: DiscussionSeatAssistantConfig;
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
  readonly onChangeCount: (count: DiscussionAssistantCount) => void;
  readonly onChangeModel: (model: BenchmarkModelSpec) => void;
  readonly onChangeEffect: (effect: string) => void;
  readonly onChangeSkills: (skills: readonly string[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  const modelCatalog = useModelCatalog();
  const assistantSkills = config.attachedSkills ?? [];

  return (
    <div className="space-y-2.5 border-t border-[var(--card-border)] pt-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
        <ProfilesIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
        <span>{t('discussionSetup.debaterCard.researchAssistants')}</span>
      </div>

      <div
        role="group"
        aria-label={t('discussionSetup.debaterCard.assistantCountAria', { seat: pickerLabel })}
        data-testid={`discussion-seat-assistant-count-${seatKey}`}
        className="grid grid-cols-4 gap-1 rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-1"
      >
        {DISCUSSION_ASSISTANT_COUNTS.map((option) => {
          const isSelected = config.count === option;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={isSelected}
              data-count={String(option)}
              onClick={() => {
                onChangeCount(option);
              }}
              className={`cursor-pointer rounded-lg px-2 py-1.5 text-center text-xs transition-colors ${
                isSelected
                  ? 'bg-[var(--foreground)] font-semibold text-[var(--background)] shadow-xs'
                  : 'font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              {t(ASSISTANT_COUNT_LABEL_KEYS[option])}
            </button>
          );
        })}
      </div>

      {config.count > 0 ? (
        <div
          data-testid={`discussion-seat-assistant-panel-${seatKey}`}
          className="space-y-2.5 pt-0.5"
        >
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">
                {t('discussionSetup.debaterCard.assistantModel')}
              </span>
              <select
                aria-label={t('discussionSetup.debaterCard.assistantModelAria', { seat: pickerLabel })}
                data-testid={`discussion-seat-assistant-model-select-${seatKey}`}
                value={config.model.id}
                onChange={(event) => {
                  const found = modelCatalog.discussionAssistantModels.find(
                    (item) => item.id === event.target.value,
                  );
                  if (found !== undefined) {
                    onChangeModel(found);
                  }
                }}
                className="w-full rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-2.5 py-2 text-xs text-[var(--foreground)] focus:border-[var(--link)] focus:outline-none"
              >
                {modelCatalog.discussionAssistantModels.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.displayName}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">
                {t('discussionSetup.debaterCard.assistantEffort')}
              </span>
              <select
                aria-label={t('discussionSetup.debaterCard.assistantEffortAria', { seat: pickerLabel })}
                data-testid={`discussion-seat-assistant-effect-select-${seatKey}`}
                value={config.effect}
                onChange={(event) => {
                  onChangeEffect(event.target.value);
                }}
                className="w-full rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-2.5 py-2 text-xs text-[var(--foreground)] focus:border-[var(--link)] focus:outline-none"
              >
                {config.model.effects.map((eff) => (
                  <option key={eff} value={eff}>
                    {formatNativeEffectTitle(eff)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="space-y-0.5 text-[11px] leading-relaxed text-[var(--muted-foreground)]">
            <p>{t('discussionSetup.debaterCard.assistantSharedNote', { people: String(config.count) })}</p>
            <p>
              {t(enableWebSearch ? 'discussionSetup.debaterCard.assistantScopeWeb' : 'discussionSetup.debaterCard.assistantScopeLocal')}
            </p>
            <p>{t('discussionSetup.debaterCard.assistantReadOnly')}</p>
          </div>

          <DiscussionSeatSkillTextarea
            label={t('discussionSetup.debaterCard.assistantSkills')}
            scopeHint={t('discussionSetup.debaterCard.assistantSkillsScope')}
            placeholder="$source-check"
            ariaLabel={t('discussionSetup.debaterCard.assistantSkillsAria', { seat: pickerLabel })}
            testId={`discussion-seat-assistant-skills-${seatKey}`}
            skills={assistantSkills}
            availableSkills={availableSkills}
            skillPackages={skillPackages}
            onChangeSkills={onChangeSkills}
          />
        </div>
      ) : null}
    </div>
  );
}

function DebaterBlockedNotice({
  seatKey,
  reasonText,
}: {
  readonly seatKey: string;
  readonly reasonText: string | null;
}): ReactElement | null {
  if (reasonText === null) {
    return null;
  }
  return (
    <div
      role="status"
      data-testid={`discussion-seat-blocked-${seatKey}`}
      className="flex items-start gap-1.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--error)]"
    >
      <AlertIcon className="mt-0.5 size-3.5 shrink-0" />
      <span className="min-w-0 leading-snug">{reasonText}</span>
    </div>
  );
}

function DebaterCardExpandedBody({
  seatKey,
  participantId,
  pickerLabel,
  enableWebSearch,
  model,
  selectedEffect,
  selectedProfileId,
  profiles,
  personaId,
  personaOptions,
  attachedSkills,
  availableSkills,
  skillPackages,
  assistantConfig,
  availabilityMap,
  blockedReason,
  onFocusPersonaPicker,
  onChangePersona,
  onSelectProfile,
  onChangeModel,
  onChangeEffect,
  onChangeSkills,
  onChangeAssistantCount,
  onChangeAssistantModel,
  onChangeAssistantEffect,
  onChangeAssistantSkills,
}: {
  readonly seatKey: string;
  readonly participantId: string;
  readonly pickerLabel: string;
  readonly enableWebSearch: boolean;
  readonly model: BenchmarkModelSpec;
  readonly selectedEffect: string;
  readonly selectedProfileId: string | null;
  readonly profiles: readonly AgentProfileView[];
  readonly personaId: string | null;
  readonly personaOptions: readonly DiscussionPersonaItem[];
  readonly attachedSkills: readonly string[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
  readonly assistantConfig: DiscussionSeatAssistantConfig;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly blockedReason: string | null;
  readonly onFocusPersonaPicker: () => void;
  readonly onChangePersona: (personaId: string | null) => void;
  readonly onSelectProfile: (
    profileId: string,
    model: BenchmarkModelSpec,
    effect: string,
  ) => void;
  readonly onChangeModel: (model: BenchmarkModelSpec) => void;
  readonly onChangeEffect: (effect: string) => void;
  readonly onChangeSkills: (skills: readonly string[]) => void;
  readonly onChangeAssistantCount: (count: DiscussionAssistantCount) => void;
  readonly onChangeAssistantModel: (model: BenchmarkModelSpec) => void;
  readonly onChangeAssistantEffect: (effect: string) => void;
  readonly onChangeAssistantSkills: (skills: readonly string[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="space-y-3 border-t border-[var(--card-border)] px-3.5 pt-3 pb-3.5">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
            {t('discussionSetup.shared.selectedPersona')}
          </span>
          <button
            type="button"
            data-testid={`discussion-seat-change-persona-${seatKey}`}
            onClick={onFocusPersonaPicker}
            className="inline-flex cursor-pointer items-center gap-0.5 text-xs font-medium text-[var(--link)] hover:underline"
          >
            <span>{t('discussionSetup.shared.change')}</span>
            <ChevronRightIcon className="size-3.5 shrink-0" />
          </button>
        </div>
        <select
          aria-label={t('discussionSetup.debaterCard.personaAria', { seat: participantId })}
          data-testid={`discussion-roster-seat-persona-${participantId}`}
          value={personaId ?? ''}
          onChange={(event) => {
            onChangePersona(event.target.value.length > 0 ? event.target.value : null);
          }}
          className="w-full rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-2.5 py-2 text-xs text-[var(--foreground)] focus:border-[var(--link)] focus:outline-none"
        >
          <option value="">{t('discussionSetup.debaterCard.defaultPersona')}</option>
          {personaOptions.map((persona) => (
            <option key={persona.personaId} value={persona.personaId}>
              {persona.displayName}
            </option>
          ))}
        </select>
      </div>

      <DiscussionSeatModelSourceControl
        seatKey={seatKey}
        pickerLabel={pickerLabel}
        model={model}
        selectedEffect={selectedEffect}
        selectedProfileId={selectedProfileId}
        profiles={profiles}
        availabilityMap={availabilityMap}
        onSelectProfile={onSelectProfile}
        onSelectDirectModel={onChangeModel}
        onSelectDirectEffect={onChangeEffect}
      />

      {selectedEffect === 'ultra' ||
      selectedEffect === 'extra' ||
      resolveMaxEffectVariant(selectedEffect, model.provider, model.id) !== null ? (
        <DiscussionEffectCallout
          testIdSuffix={seatKey}
          selectedEffect={selectedEffect}
          provider={model.provider}
          modelId={model.id}
          effectBurstKey={0}
          reduceMotion={true}
        />
      ) : null}

      <DebaterBlockedNotice seatKey={seatKey} reasonText={blockedReason} />

      <DiscussionSeatSkillTextarea
        label={t('discussionSetup.shared.seatSkills')}
        scopeHint={t('discussionSetup.debaterCard.seatSkillsScope')}
        placeholder="$counterexample"
        ariaLabel={t('discussionSetup.debaterCard.seatSkillsAria', { seat: pickerLabel })}
        testId={`discussion-seat-skills-${seatKey}`}
        skills={attachedSkills}
        availableSkills={availableSkills}
        skillPackages={skillPackages}
        onChangeSkills={onChangeSkills}
      />

      <DebaterAssistantSection
        seatKey={seatKey}
        pickerLabel={pickerLabel}
        enableWebSearch={enableWebSearch}
        config={assistantConfig}
        availableSkills={availableSkills}
        skillPackages={skillPackages}
        onChangeCount={onChangeAssistantCount}
        onChangeModel={onChangeAssistantModel}
        onChangeEffect={onChangeAssistantEffect}
        onChangeSkills={onChangeAssistantSkills}
      />
    </div>
  );
}

function DebaterSeatAvatar({ seatKey }: { readonly seatKey: string }): ReactElement {
  const role = seatIdToRole(seatKey);
  if (role !== null && role !== 'moderator') {
    const accent = getSeatAccentClasses(role);
    return (
      <span
        data-testid={`discussion-seat-badge-${seatKey}`}
        className={`flex size-8 shrink-0 items-center justify-center rounded-full border text-xs font-bold tracking-tight ${accent.avatar}`}
      >
        {debaterRoleToLetter(role)}
      </span>
    );
  }
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] text-[var(--muted-foreground)]">
      <ProfilesIcon className="size-4" />
    </span>
  );
}

function DebaterCardHeaderRow({
  seatKey,
  headerTitle,
  boundProfileName,
  model,
  selectedEffect,
  assistantSummary,
  skillCount,
  expanded,
  removable,
  onToggleExpanded,
  onRemove,
}: {
  readonly seatKey: string;
  readonly headerTitle: string;
  readonly boundProfileName: string | null;
  readonly model: BenchmarkModelSpec;
  readonly selectedEffect: string;
  readonly assistantSummary: string;
  readonly skillCount: number;
  readonly expanded: boolean;
  readonly removable: boolean;
  readonly onToggleExpanded: () => void;
  readonly onRemove?: (() => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-2 px-3.5 py-3">
      <button
        type="button"
        data-testid={`discussion-seat-toggle-${seatKey}`}
        aria-expanded={expanded}
        onClick={onToggleExpanded}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
      >
        <DebaterSeatAvatar seatKey={seatKey} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-[var(--foreground)]">
            {headerTitle}
          </div>
          <div className="flex items-center gap-1 truncate text-xs text-[var(--muted-foreground)] tabular-nums">
            <DiscussionSeatEffectEmblem
              effect={selectedEffect}
              provider={model.provider}
              modelId={model.id}
              className="size-3 shrink-0"
            />
            <span className="truncate">
              {boundProfileName !== null ? (
                <span
                  data-testid={`discussion-seat-profile-tag-${seatKey}`}
                  className="font-medium text-[var(--link)]"
                >
                  {t('discussionSetup.debaterCard.profileTag', { name: boundProfileName })}
                </span>
              ) : null}
              {t('discussionSetup.shared.seatSummary', {
                model: model.displayName,
                effect: formatNativeEffectTitle(selectedEffect),
                assistants: assistantSummary,
                skills: String(skillCount),
              })}
            </span>
          </div>
        </div>
        <ChevronDownIcon
          className={`size-4 shrink-0 text-[var(--muted-foreground)] transition-transform duration-150 ${
            expanded ? 'rotate-180' : ''
          }`}
        />
      </button>

      {removable && onRemove !== undefined ? (
        <button
          type="button"
          data-testid={`discussion-remove-seat-${seatKey}`}
          aria-label={t('discussionSetup.debaterCard.removeSeatAria', { name: headerTitle })}
          onClick={onRemove}
          className="shrink-0 cursor-pointer rounded-full p-1 text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
        >
          <CloseIcon className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}

function resolveDebaterCardViewMeta(input: {
  readonly seatKey: string;
  readonly participantId: string;
  readonly displayName: string;
  readonly allPersonas: readonly DiscussionPersonaItem[];
  readonly personaId: string | null;
  readonly profiles: readonly AgentProfileView[];
  readonly selectedProfileId: string | null;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly modelId: string;
}): {
  readonly headerTitle: string;
  readonly boundProfileName: string | null;
  readonly blockedReason: string | null;
  readonly cardTestId: string;
} {
  const assigned =
    input.personaId !== null
      ? input.allPersonas.find((item) => item.personaId === input.personaId)
      : undefined;
  const boundProfileName =
    input.selectedProfileId !== null
      ? (input.profiles.find((item) => item.profileId === input.selectedProfileId)?.displayName ??
        null)
      : null;
  const avail = input.availabilityMap?.get(input.modelId);
  const blockedReason = avail !== undefined && !avail.usable ? avail.reasonText : null;
  const isCanonicalSeatKey =
    input.seatKey === 'a' ||
    input.seatKey === 'b' ||
    input.seatKey === 'c' ||
    input.seatKey === 'd' ||
    input.seatKey === 'e';
  const cardTestId = isCanonicalSeatKey
    ? `discussion-seat-${input.seatKey}`
    : `discussion-roster-seat-${input.participantId}`;
  const headerTitle =
    assigned !== undefined ? `${input.displayName} · ${assigned.displayName}` : input.displayName;
  return {
    headerTitle,
    boundProfileName,
    blockedReason,
    cardTestId,
  };
}

/**
 * Accordion Debater card inside the left-column `이번 토론의 구성` roster.
 */
export function DiscussionCouncilDebaterCard({
  seatKey,
  participantId,
  pickerLabel,
  displayName,
  removable,
  expanded,
  isPersonaTarget,
  enableWebSearch,
  onToggleExpanded,
  onFocusPersonaPicker,
  model,
  selectedEffect,
  selectedProfileId = null,
  profiles = [],
  personaId,
  attachedSkills,
  availableSkills,
  skillPackages,
  allPersonas,
  assistantConfig,
  availabilityMap,
  onRemove,
  onSelectProfile,
  onChangeModel,
  onChangeEffect,
  onChangePersona,
  onChangeSkills,
  onChangeAssistantCount,
  onChangeAssistantModel,
  onChangeAssistantEffect,
  onChangeAssistantSkills,
}: DiscussionCouncilDebaterCardProps): ReactElement {
  const { t } = useTranslation();
  const personaOptions = useMemo(
    () => buildDebaterPersonaOptions(allPersonas, personaId, seatKey),
    [allPersonas, personaId, seatKey],
  );
  const { headerTitle, boundProfileName, blockedReason, cardTestId } = resolveDebaterCardViewMeta({
    seatKey,
    participantId,
    displayName,
    allPersonas,
    personaId,
    profiles,
    selectedProfileId,
    availabilityMap,
    modelId: model.id,
  });
  const assistantSummary =
    assistantConfig.count > 0
      ? t('discussionSetup.debaterCard.assistantSummary', { people: String(assistantConfig.count) })
      : t('discussionSetup.shared.noAssistants');
  const maxVariant = resolveMaxEffectVariant(selectedEffect, model.provider, model.id);
  const extraVariant = resolveExtraEffectVariant(selectedEffect, model.id);
  const handleSelectProfile = (
    profileId: string,
    nextModel: BenchmarkModelSpec,
    nextEffect: string,
  ): void => {
    if (onSelectProfile !== undefined) {
      onSelectProfile(profileId, nextModel, nextEffect);
      return;
    }
    onChangeModel(nextModel);
    onChangeEffect(nextEffect);
  };

  return (
    <div
      data-testid={cardTestId}
      data-speaking="false"
      data-ultra={selectedEffect === 'ultra' ? 'true' : 'false'}
      data-extra={selectedEffect === 'extra' ? 'true' : 'false'}
      data-extra-variant={extraVariant ?? 'false'}
      data-max={maxVariant ?? 'false'}
      className={`rounded-2xl border bg-[var(--card)] transition-colors ${
        isPersonaTarget ? 'border-[var(--link)] ring-1 ring-[var(--link)]/25' : 'border-[var(--card-border)]'
      }`}
    >
      <DebaterCardHeaderRow
        seatKey={seatKey}
        headerTitle={headerTitle}
        boundProfileName={boundProfileName}
        model={model}
        selectedEffect={selectedEffect}
        assistantSummary={assistantSummary}
        skillCount={attachedSkills.length}
        expanded={expanded}
        removable={removable}
        onToggleExpanded={onToggleExpanded}
        onRemove={onRemove}
      />

      {!expanded && blockedReason !== null ? (
        <div className="mx-3.5 mb-3">
          <DebaterBlockedNotice seatKey={seatKey} reasonText={blockedReason} />
        </div>
      ) : null}

      {expanded ? (
        <DebaterCardExpandedBody
          seatKey={seatKey}
          participantId={participantId}
          pickerLabel={pickerLabel}
          enableWebSearch={enableWebSearch}
          model={model}
          selectedEffect={selectedEffect}
          selectedProfileId={selectedProfileId}
          profiles={profiles}
          personaId={personaId}
          personaOptions={personaOptions}
          attachedSkills={attachedSkills}
          availableSkills={availableSkills}
          skillPackages={skillPackages}
          assistantConfig={assistantConfig}
          availabilityMap={availabilityMap}
          blockedReason={blockedReason}
          onFocusPersonaPicker={onFocusPersonaPicker}
          onChangePersona={onChangePersona}
          onSelectProfile={handleSelectProfile}
          onChangeModel={onChangeModel}
          onChangeEffect={onChangeEffect}
          onChangeSkills={onChangeSkills}
          onChangeAssistantCount={onChangeAssistantCount}
          onChangeAssistantModel={onChangeAssistantModel}
          onChangeAssistantEffect={onChangeAssistantEffect}
          onChangeAssistantSkills={onChangeAssistantSkills}
        />
      ) : null}
    </div>
  );
}
