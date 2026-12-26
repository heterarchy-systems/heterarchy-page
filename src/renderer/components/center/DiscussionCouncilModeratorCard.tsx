import { useMemo, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DiscussionPersonaItem,
  ModeratorSystemPromptItem,
  SkillPackageItem,
} from '../../api/types';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';
import type { ModelAvailability } from '../../config/modelAvailability';
import {
  formatNativeEffectTitle,
  type BenchmarkModelSpec,
} from '../../config/modelCatalog';
import {
  AlertIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ShieldIcon,
} from '../icons/MonolineIcons';
import { DiscussionSeatModelSourceControl } from './DiscussionSeatModelSourceControl';
import { DiscussionSeatSkillTextarea } from './DiscussionSeatSkillTextarea';
import {
  DiscussionEffectCallout,
  DiscussionSeatEffectEmblem,
} from './ModelEffectVisuals';
import { resolveExtraEffectVariant, resolveMaxEffectVariant } from './modelEffectStyles';
import { BUILTIN_MODERATOR_PROMPT_FALLBACKS } from './discussionMultipartyConfig';

export interface DiscussionCouncilModeratorCardProps {
  readonly expanded: boolean;
  readonly isPersonaTarget: boolean;
  readonly onToggleExpanded: () => void;
  readonly onFocusPersonaPicker: () => void;
  readonly model: BenchmarkModelSpec;
  readonly selectedEffect: string;
  readonly selectedProfileId?: string | null | undefined;
  readonly profiles?: readonly AgentProfileView[] | undefined;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly moderatorPrompts: readonly ModeratorSystemPromptItem[];
  readonly selectedModeratorPromptId: string;
  readonly onSelectModeratorPrompt: (promptId: string) => void;
  readonly personas: readonly DiscussionPersonaItem[];
  readonly moderatorPersonaId: string | null;
  readonly onChangeModeratorPersona: (personaId: string | null) => void;
  readonly moderatorSkillIds: readonly string[];
  readonly onChangeModeratorSkills: (skills: readonly string[]) => void;
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
  readonly totalSkillBindings: number;
  readonly onSelectProfile?:
    | ((profileId: string, model: BenchmarkModelSpec, effect: string) => void)
    | undefined;
  readonly onChangeModel: (model: BenchmarkModelSpec) => void;
  readonly onChangeEffect: (effect: string) => void;
}

function buildModeratorPersonaOptions(
  personas: readonly DiscussionPersonaItem[],
  selectedId: string | null,
): readonly DiscussionPersonaItem[] {
  const allowed = personas.filter(
    (item) => item.roleScope === 'moderator' || item.roleScope === 'any',
  );
  if (selectedId === null || allowed.some((item) => item.personaId === selectedId)) {
    return allowed;
  }
  const current = personas.find((item) => item.personaId === selectedId);
  return current !== undefined ? [current, ...allowed] : allowed;
}

function ModeratorProtocolPills({
  promptCatalog,
  activePrompt,
  onSelectPrompt,
}: {
  readonly promptCatalog: readonly ModeratorSystemPromptItem[];
  readonly activePrompt: ModeratorSystemPromptItem | undefined;
  readonly onSelectPrompt: (promptId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-[var(--foreground)]">{t('discussionSetup.moderatorCard.protocol')}</span>
        {activePrompt !== undefined ? (
          <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
            {activePrompt.protocolKind}
          </span>
        ) : null}
      </div>
      <div
        data-testid="discussion-moderator-prompt-selector"
        className="flex flex-wrap items-center gap-1.5"
      >
        {promptCatalog.map((prompt) => {
          const selected = activePrompt?.promptId === prompt.promptId;
          return (
            <button
              key={prompt.promptId}
              type="button"
              data-testid={`discussion-moderator-prompt-${prompt.promptId}`}
              aria-pressed={selected}
              title={prompt.description}
              onClick={() => {
                onSelectPrompt(prompt.promptId);
              }}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                selected
                  ? 'border-[var(--link)] bg-[var(--link-soft)] text-[var(--link)]'
                  : 'border-[var(--card-border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              {selected ? <CheckIcon className="size-3 shrink-0" /> : null}
              <span>{prompt.displayName}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ModeratorBlockedNotice({
  reasonText,
}: {
  readonly reasonText: string | null | undefined;
}): ReactElement | null {
  if (reasonText === undefined || reasonText === null) {
    return null;
  }
  return (
    <div
      role="status"
      data-testid="discussion-seat-blocked-moderator"
      className="flex items-start gap-1.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--error)]"
    >
      <AlertIcon className="mt-0.5 size-3.5 shrink-0" />
      <span className="min-w-0 leading-snug">{reasonText}</span>
    </div>
  );
}

function ModeratorCardBody({
  model,
  selectedEffect,
  selectedProfileId,
  profiles,
  availabilityMap,
  blockedReason,
  promptCatalog,
  activePrompt,
  moderatorPersonas,
  moderatorPersonaId,
  moderatorSkillIds,
  availableSkills,
  skillPackages,
  totalSkillBindings,
  onFocusPersonaPicker,
  onChangeModeratorPersona,
  onSelectProfile,
  onChangeModel,
  onChangeEffect,
  onSelectModeratorPrompt,
  onChangeModeratorSkills,
}: {
  readonly model: BenchmarkModelSpec;
  readonly selectedEffect: string;
  readonly selectedProfileId: string | null;
  readonly profiles: readonly AgentProfileView[];
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly blockedReason: string | null;
  readonly promptCatalog: readonly ModeratorSystemPromptItem[];
  readonly activePrompt: ModeratorSystemPromptItem | undefined;
  readonly moderatorPersonas: readonly DiscussionPersonaItem[];
  readonly moderatorPersonaId: string | null;
  readonly moderatorSkillIds: readonly string[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
  readonly totalSkillBindings: number;
  readonly onFocusPersonaPicker: () => void;
  readonly onChangeModeratorPersona: (personaId: string | null) => void;
  readonly onSelectProfile: (
    profileId: string,
    model: BenchmarkModelSpec,
    effect: string,
  ) => void;
  readonly onChangeModel: (model: BenchmarkModelSpec) => void;
  readonly onChangeEffect: (effect: string) => void;
  readonly onSelectModeratorPrompt: (promptId: string) => void;
  readonly onChangeModeratorSkills: (skills: readonly string[]) => void;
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
            data-testid="discussion-seat-change-persona-moderator"
            onClick={onFocusPersonaPicker}
            className="inline-flex cursor-pointer items-center gap-0.5 text-xs font-medium text-[var(--link)] hover:underline"
          >
            <span>{t('discussionSetup.shared.change')}</span>
            <ChevronRightIcon className="size-3.5 shrink-0" />
          </button>
        </div>
        <select
          aria-label={t('discussionSetup.moderatorCard.personaAria')}
          data-testid="discussion-roster-seat-persona-moderator"
          value={moderatorPersonaId ?? ''}
          onChange={(event) => {
            onChangeModeratorPersona(event.target.value.length > 0 ? event.target.value : null);
          }}
          className="w-full rounded-xl border border-[var(--card-border)] bg-[var(--background)] px-2.5 py-2 text-xs text-[var(--foreground)] focus:border-[var(--link)] focus:outline-none"
        >
          <option value="">{t('discussionSetup.moderatorCard.defaultModerator')}</option>
          {moderatorPersonas.map((persona) => (
            <option key={persona.personaId} value={persona.personaId}>
              {persona.displayName}
            </option>
          ))}
        </select>
      </div>

      <DiscussionSeatModelSourceControl
        seatKey="moderator"
        pickerLabel={t('discussionSetup.shared.moderator')}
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
          testIdSuffix="moderator"
          selectedEffect={selectedEffect}
          provider={model.provider}
          modelId={model.id}
          effectBurstKey={0}
          reduceMotion={true}
        />
      ) : null}

      <ModeratorBlockedNotice reasonText={blockedReason} />

      <ModeratorProtocolPills
        promptCatalog={promptCatalog}
        activePrompt={activePrompt}
        onSelectPrompt={onSelectModeratorPrompt}
      />

      <DiscussionSeatSkillTextarea
        label={t('discussionSetup.shared.seatSkills')}
        scopeHint={t('discussionSetup.moderatorCard.skillsScope')}
        placeholder="$discussion-neutral-moderator"
        ariaLabel={t('discussionSetup.moderatorCard.skillsAria')}
        testId="discussion-seat-skills-moderator"
        chipsTestId="discussion-setup-moderator-only-skills"
        skills={moderatorSkillIds}
        availableSkills={availableSkills}
        skillPackages={skillPackages}
        onChangeSkills={onChangeModeratorSkills}
      />

      {totalSkillBindings > 32 ? (
        <p
          role="alert"
          data-testid="discussion-skill-limit-warning"
          className="text-[11px] font-medium text-[var(--error)]"
        >
          {t('discussionSetup.moderatorCard.skillLimit', { total: String(totalSkillBindings) })}
        </p>
      ) : null}
    </div>
  );
}

function ModeratorCardHeaderButton({
  titleLabel,
  boundProfileName,
  model,
  selectedEffect,
  skillCount,
  expanded,
  onToggleExpanded,
}: {
  readonly titleLabel: string;
  readonly boundProfileName: string | null;
  readonly model: BenchmarkModelSpec;
  readonly selectedEffect: string;
  readonly skillCount: number;
  readonly expanded: boolean;
  readonly onToggleExpanded: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      data-testid="discussion-seat-toggle-moderator"
      aria-expanded={expanded}
      onClick={onToggleExpanded}
      className="flex w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left"
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[var(--link-soft)] text-[var(--link)]">
        <ShieldIcon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-[var(--foreground)]">{titleLabel}</div>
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
                data-testid="discussion-seat-profile-tag-moderator"
                className="font-medium text-[var(--link)]"
              >
                {t('discussionSetup.debaterCard.profileTag', { name: boundProfileName })}
              </span>
            ) : null}
            {t('discussionSetup.shared.seatSummary', {
              model: model.displayName,
              effect: formatNativeEffectTitle(selectedEffect),
              assistants: t('discussionSetup.shared.noAssistants'),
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
  );
}

function resolveModeratorCardViewMeta(input: {
  readonly personas: readonly DiscussionPersonaItem[];
  readonly moderatorPersonaId: string | null;
  readonly profiles: readonly AgentProfileView[];
  readonly selectedProfileId: string | null;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly modelId: string;
  readonly defaultTitle: string;
}): {
  readonly titleLabel: string;
  readonly boundProfileName: string | null;
  readonly blockedReason: string | null;
} {
  const assigned =
    input.moderatorPersonaId !== null
      ? input.personas.find((item) => item.personaId === input.moderatorPersonaId)
      : undefined;
  const boundProfileName =
    input.selectedProfileId !== null
      ? (input.profiles.find((item) => item.profileId === input.selectedProfileId)?.displayName ??
        null)
      : null;
  const avail = input.availabilityMap?.get(input.modelId);
  const blockedReason = avail !== undefined && !avail.usable ? avail.reasonText : null;
  return {
    titleLabel: assigned?.displayName ?? input.defaultTitle,
    boundProfileName,
    blockedReason,
  };
}

/**
 * Collapsible Moderator card inside the left-column `이번 토론의 구성` roster.
 */
export function DiscussionCouncilModeratorCard({
  expanded,
  isPersonaTarget,
  onToggleExpanded,
  onFocusPersonaPicker,
  model,
  selectedEffect,
  selectedProfileId = null,
  profiles = [],
  availabilityMap,
  moderatorPrompts,
  selectedModeratorPromptId,
  onSelectModeratorPrompt,
  personas,
  moderatorPersonaId,
  onChangeModeratorPersona,
  moderatorSkillIds,
  onChangeModeratorSkills,
  availableSkills,
  skillPackages,
  totalSkillBindings,
  onSelectProfile,
  onChangeModel,
  onChangeEffect,
}: DiscussionCouncilModeratorCardProps): ReactElement {
  const { t } = useTranslation();
  const promptCatalog =
    moderatorPrompts.length > 0 ? moderatorPrompts : BUILTIN_MODERATOR_PROMPT_FALLBACKS;
  const activePrompt =
    promptCatalog.find((item) => item.promptId === selectedModeratorPromptId) ?? promptCatalog[0];
  const moderatorPersonas = useMemo(
    () => buildModeratorPersonaOptions(personas, moderatorPersonaId),
    [personas, moderatorPersonaId],
  );
  const { titleLabel, boundProfileName, blockedReason } = resolveModeratorCardViewMeta({
    personas,
    moderatorPersonaId,
    profiles,
    selectedProfileId,
    availabilityMap,
    modelId: model.id,
    defaultTitle: t('discussionSetup.moderatorCard.defaultModerator'),
  });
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
    <section
      aria-label={t('discussionSetup.moderatorCard.sectionAria')}
      data-testid="discussion-seat-moderator"
      data-speaking="false"
      data-ultra={selectedEffect === 'ultra' ? 'true' : 'false'}
      data-extra={selectedEffect === 'extra' ? 'true' : 'false'}
      data-extra-variant={extraVariant ?? 'false'}
      data-max={maxVariant ?? 'false'}
      className={`rounded-2xl border bg-[var(--card)] transition-colors ${
        isPersonaTarget ? 'border-[var(--link)] ring-1 ring-[var(--link)]/25' : 'border-[var(--card-border)]'
      }`}
    >
      <ModeratorCardHeaderButton
        titleLabel={titleLabel}
        boundProfileName={boundProfileName}
        model={model}
        selectedEffect={selectedEffect}
        skillCount={moderatorSkillIds.length}
        expanded={expanded}
        onToggleExpanded={onToggleExpanded}
      />

      {!expanded && blockedReason !== null ? (
        <div className="mx-3.5 mb-3">
          <ModeratorBlockedNotice reasonText={blockedReason} />
        </div>
      ) : null}

      {expanded ? (
        <ModeratorCardBody
          model={model}
          selectedEffect={selectedEffect}
          selectedProfileId={selectedProfileId}
          profiles={profiles}
          availabilityMap={availabilityMap}
          blockedReason={blockedReason}
          promptCatalog={promptCatalog}
          activePrompt={activePrompt}
          moderatorPersonas={moderatorPersonas}
          moderatorPersonaId={moderatorPersonaId}
          moderatorSkillIds={moderatorSkillIds}
          availableSkills={availableSkills}
          skillPackages={skillPackages}
          totalSkillBindings={totalSkillBindings}
          onFocusPersonaPicker={onFocusPersonaPicker}
          onChangeModeratorPersona={onChangeModeratorPersona}
          onSelectProfile={handleSelectProfile}
          onChangeModel={onChangeModel}
          onChangeEffect={onChangeEffect}
          onSelectModeratorPrompt={onSelectModeratorPrompt}
          onChangeModeratorSkills={onChangeModeratorSkills}
        />
      ) : null}
    </section>
  );
}
