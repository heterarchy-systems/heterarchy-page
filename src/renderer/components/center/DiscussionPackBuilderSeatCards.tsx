import { useState, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  DiscussionPersonaItem,
  ModeratorSystemPromptItem,
  SkillPackageItem,
} from '../../api/types';
import type { ModelAvailability } from '../../config/modelAvailability';
import {
  formatNativeEffectTitle,
  useModelCatalog,
} from '../../config/modelCatalog';
import { TW_FIELD_LABEL, TW_INPUT_COMPACT } from '../../styles/twTokens';
import type { AgentProfileView, WorkspaceSkillView } from '../types/uiModels';
import { CheckIcon, ChevronDownIcon, CloseIcon, ShieldIcon } from '../icons/MonolineIcons';
import { DiscussionSeatModelSourceControl } from './DiscussionSeatModelSourceControl';
import { DiscussionSeatSkillTextarea } from './DiscussionSeatSkillTextarea';
import { DISCUSSION_ASSISTANT_COUNTS } from './discussionAssistantConfig';
import { BUILTIN_MODERATOR_PROMPT_FALLBACKS } from './discussionMultipartyConfig';
import type { DiscussionPackBuilderSeatDraft } from './discussionPackSerializer';
import {
  DISCUSSION_DEBATER_ROLES,
  debaterRoleToLetter,
  getSeatAccentClasses,
} from './discussionRoundtableSeats';

const FIELD_LABEL_CLASS = TW_FIELD_LABEL;
const SELECT_CLASS = TW_INPUT_COMPACT;

/** Model · effort · (profile) summary shared by every seat header. */
function useSeatModelSummary(seat: DiscussionPackBuilderSeatDraft, profiles: readonly AgentProfileView[]): string {
  const { t } = useTranslation();
  const profile =
    seat.profileId !== null ? profiles.find((item) => item.profileId === seat.profileId) : undefined;
  const base = `${seat.model.displayName} · ${formatNativeEffectTitle(seat.effect)}`;
  return profile !== undefined
    ? `${t('discussionSetup.packSeat.summaryProfile', { name: profile.displayName })} · ${base}`
    : base;
}

/**
 * Collapsible seat row: the closed state is a one-line summary (persona, role, model), the open
 * state holds the full editor. A newly added or still-empty seat starts open.
 */
function PackSeatShell({
  testId,
  badge,
  badgeClassName,
  title,
  meta,
  defaultOpen,
  removeLabel,
  removeTestId,
  onRemove,
  children,
}: {
  readonly testId: string;
  readonly badge: ReactNode;
  readonly badgeClassName?: string | undefined;
  readonly title: string;
  readonly meta: string;
  readonly defaultOpen: boolean;
  readonly removeLabel?: string | undefined;
  readonly removeTestId?: string | undefined;
  readonly onRemove?: (() => void) | undefined;
  readonly children: ReactNode;
}): ReactElement {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="relative">
      <details
        data-testid={testId}
        open={open}
        onToggle={(event) => {
          setOpen(event.currentTarget.open);
        }}
        className="group rounded-xl border border-[var(--card-border)] bg-[var(--card)] open:border-[var(--border)]"
      >
        <summary
          className={`flex cursor-pointer list-none items-center gap-3 rounded-xl px-3.5 py-2.5 transition-colors hover:bg-[var(--sidebar)]/60 [&::-webkit-details-marker]:hidden ${onRemove !== undefined ? 'pr-20' : 'pr-10'}`}
        >
          <span
            className={`flex size-7 shrink-0 items-center justify-center rounded-lg border text-[11px] font-semibold tabular-nums ${
              badgeClassName ?? 'border-transparent bg-[var(--secondary)] text-[var(--foreground)]'
            }`}
          >
            {badge}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-[var(--foreground)]">{title}</span>
            <span className="block truncate text-[11px] text-[var(--muted-foreground)]">{meta}</span>
          </span>
        </summary>
        <div className="space-y-3.5 border-t border-[var(--card-border)] px-3.5 pt-3.5 pb-4">{children}</div>
      </details>
      <ChevronDownIcon
        className={`pointer-events-none absolute top-5 right-3.5 size-3.5 text-[var(--muted-foreground)] transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
      />
      {onRemove !== undefined ? (
        <button
          type="button"
          aria-label={removeLabel}
          title={removeLabel}
          data-testid={removeTestId ?? `${testId}-remove`}
          onClick={onRemove}
          className="absolute top-3.5 right-9 flex size-7 cursor-pointer items-center justify-center rounded-full text-[var(--muted-foreground)] transition-colors hover:bg-[var(--error-soft)] hover:text-[var(--error)]"
        >
          <CloseIcon className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}

export interface PackBuilderModeratorCardProps {
  readonly seat: DiscussionPackBuilderSeatDraft;
  readonly moderatorPromptId: string;
  readonly moderatorPersonas: readonly DiscussionPersonaItem[];
  readonly moderatorPrompts: readonly ModeratorSystemPromptItem[];
  readonly profiles: readonly AgentProfileView[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly onChangeModeratorPromptId: (promptId: string) => void;
  readonly onChangeSeat: (patch: Partial<DiscussionPackBuilderSeatDraft>) => void;
}

/** Moderator seat row inside the visual Discussion Pack Builder. */
export function PackBuilderModeratorCard({
  seat,
  moderatorPromptId,
  moderatorPersonas,
  moderatorPrompts,
  profiles,
  availableSkills,
  skillPackages,
  availabilityMap,
  onChangeModeratorPromptId,
  onChangeSeat,
}: PackBuilderModeratorCardProps): ReactElement {
  const { t } = useTranslation();
  const promptCatalog =
    moderatorPrompts.length > 0 ? moderatorPrompts : BUILTIN_MODERATOR_PROMPT_FALLBACKS;
  const persona = moderatorPersonas.find((item) => item.personaId === seat.personaId);
  const prompt = promptCatalog.find((item) => item.promptId === moderatorPromptId);
  const modelSummary = useSeatModelSummary(seat, profiles);
  const meta = [t('discussionSetup.packSeat.moderator'), modelSummary, prompt?.displayName]
    .filter((part): part is string => part !== undefined)
    .join(' · ');

  return (
    <PackSeatShell
      testId="pack-builder-moderator-card"
      badge={<ShieldIcon className="size-3.5 text-[var(--link)]" />}
      title={persona?.displayName ?? t('discussionSetup.packSeat.unassigned')}
      meta={meta}
      defaultOpen={seat.personaId.length === 0}
    >
      <label className="block space-y-1">
        <span className={FIELD_LABEL_CLASS}>{t('discussionSetup.packSeat.moderatorPersona')}</span>
        <select
          aria-label={t('discussionSetup.packSeat.moderatorPersonaAria')}
          data-testid="pack-builder-moderator-persona"
          value={seat.personaId}
          onChange={(event) => {
            onChangeSeat({ personaId: event.target.value });
          }}
          className={SELECT_CLASS}
        >
          <option value="">{t('discussionSetup.packSeat.moderatorPersonaPlaceholder')}</option>
          {moderatorPersonas.map((item) => (
            <option key={item.personaId} value={item.personaId}>
              {item.displayName}
            </option>
          ))}
        </select>
      </label>

      <div className="space-y-1.5">
        <span className={FIELD_LABEL_CLASS}>{t('discussionSetup.packSeat.protocol')}</span>
        <div data-testid="pack-builder-moderator-prompts" className="flex flex-wrap items-center gap-1.5">
          {promptCatalog.map((item) => {
            const selected = moderatorPromptId === item.promptId;
            return (
              <button
                key={item.promptId}
                type="button"
                data-testid={`pack-builder-moderator-prompt-${item.promptId}`}
                aria-pressed={selected}
                onClick={() => {
                  onChangeModeratorPromptId(item.promptId);
                }}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  selected
                    ? 'border-[var(--link)] bg-[var(--link-soft)] text-[var(--link)]'
                    : 'border-[var(--card-border)] bg-[var(--background)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                {selected ? <CheckIcon className="size-3 shrink-0" /> : null}
                <span>{item.displayName}</span>
              </button>
            );
          })}
        </div>
      </div>

      <DiscussionSeatModelSourceControl
        seatKey="pack-moderator"
        pickerLabel={t('discussionSetup.packSeat.moderatorPicker')}
        model={seat.model}
        selectedEffect={seat.effect}
        selectedProfileId={seat.profileId}
        profiles={profiles}
        availabilityMap={availabilityMap}
        onSelectProfile={(profileId, model, effect) => {
          onChangeSeat({ profileId, model, effect });
        }}
        onSelectDirectModel={(model) => {
          onChangeSeat({ profileId: null, model, effect: model.defaultEffect });
        }}
        onSelectDirectEffect={(effect) => {
          onChangeSeat({ profileId: null, effect });
        }}
      />

      <DiscussionSeatSkillTextarea
        label={t('discussionSetup.packSeat.moderatorSkills')}
        scopeHint={t('discussionSetup.packSeat.moderatorSkillsHint')}
        placeholder="$discussion-neutral-moderator"
        ariaLabel={t('discussionSetup.packSeat.moderatorSkillsAria')}
        testId="pack-builder-moderator-skills"
        skills={seat.attachedSkills}
        availableSkills={availableSkills}
        skillPackages={skillPackages}
        onChangeSkills={(attachedSkills) => {
          onChangeSeat({ attachedSkills });
        }}
      />
    </PackSeatShell>
  );
}

export interface PackBuilderDebaterSeatCardProps {
  readonly index: number;
  readonly seat: DiscussionPackBuilderSeatDraft;
  readonly debaterPersonas: readonly DiscussionPersonaItem[];
  readonly profiles: readonly AgentProfileView[];
  readonly availableSkills?: readonly WorkspaceSkillView[] | undefined;
  readonly skillPackages?: readonly SkillPackageItem[] | undefined;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly defaultOpen?: boolean | undefined;
  readonly onRemove?: (() => void) | undefined;
  readonly onChangeSeat: (patch: Partial<DiscussionPackBuilderSeatDraft>) => void;
}

/** Single debater seat row inside the visual Discussion Pack Builder. */
export function PackBuilderDebaterSeatCard({
  index,
  seat,
  debaterPersonas,
  profiles,
  availableSkills,
  skillPackages,
  availabilityMap,
  defaultOpen = false,
  onRemove,
  onChangeSeat,
}: PackBuilderDebaterSeatCardProps): ReactElement {
  const { t } = useTranslation();
  const modelCatalog = useModelCatalog();
  const roleKey = DISCUSSION_DEBATER_ROLES[index] ?? 'e';
  const seatLetter = debaterRoleToLetter(roleKey);
  const seatAccent = getSeatAccentClasses(roleKey);
  const seatLabel = t('discussionSetup.packSeat.debater', { n: index + 1 });
  const seatKey = `pack-debater-${String(index)}`;
  const assignedPersona = debaterPersonas.find((p) => p.personaId === seat.personaId);
  const modelSummary = useSeatModelSummary(seat, profiles);
  const assistantLabel = (count: number): string =>
    count === 0
      ? t('discussionSetup.packSeat.assistantNone')
      : t('discussionSetup.packSeat.assistantN', { n: count });
  const meta = [
    seatLabel,
    modelSummary,
    seat.assistantCount === 0
      ? t('discussionSetup.packSeat.summaryAssistantsNone')
      : t('discussionSetup.packSeat.summaryAssistants', { n: seat.assistantCount }),
    t('discussionSetup.packSeat.summarySkills', { n: seat.attachedSkills.length }),
  ].join(' · ');

  return (
    <PackSeatShell
      testId={`discussion-pack-builder-debater-${String(index)}`}
      badge={seatLetter}
      badgeClassName={seatAccent.badge}
      title={assignedPersona?.displayName ?? t('discussionSetup.packSeat.unassigned')}
      meta={meta}
      defaultOpen={defaultOpen || seat.personaId.length === 0}
      removeLabel={t('discussionSetup.packSeat.removeAria', { seat: seatLabel })}
      removeTestId={`discussion-pack-builder-remove-seat-${roleKey}`}
      onRemove={onRemove}
    >
      <label className="block space-y-1">
        <span className={FIELD_LABEL_CLASS}>{t('discussionSetup.packSeat.persona')}</span>
        <select
          aria-label={t('discussionSetup.packSeat.personaAria', { seat: seatLabel })}
          data-testid={`pack-builder-debater-persona-${String(index)}`}
          value={seat.personaId}
          onChange={(event) => {
            onChangeSeat({ personaId: event.target.value });
          }}
          className={SELECT_CLASS}
        >
          <option value="">{t('discussionSetup.packSeat.personaPlaceholder')}</option>
          {debaterPersonas.map((persona) => (
            <option key={persona.personaId} value={persona.personaId}>
              {persona.displayName}
            </option>
          ))}
        </select>
      </label>

      <DiscussionSeatModelSourceControl
        seatKey={seatKey}
        pickerLabel={seatLabel}
        model={seat.model}
        selectedEffect={seat.effect}
        selectedProfileId={seat.profileId}
        profiles={profiles}
        availabilityMap={availabilityMap}
        onSelectProfile={(profileId, model, effect) => {
          onChangeSeat({ profileId, model, effect });
        }}
        onSelectDirectModel={(model) => {
          onChangeSeat({ profileId: null, model, effect: model.defaultEffect });
        }}
        onSelectDirectEffect={(effect) => {
          onChangeSeat({ profileId: null, effect });
        }}
      />

      <details
        data-testid={`pack-builder-debater-extras-${String(index)}`}
        className="rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)]/45 px-3 py-2"
      >
        <summary className="cursor-pointer text-[11px] font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
          {t('discussionSetup.packSeat.extras', {
            assistants: assistantLabel(seat.assistantCount),
            skills: seat.attachedSkills.length,
          })}
        </summary>

        <div className="mt-3 space-y-3 border-t border-[var(--card-border)] pt-3">
          <div className="space-y-1.5">
            <span className={FIELD_LABEL_CLASS}>{t('discussionSetup.packSeat.assistantCount')}</span>
            <div
              role="group"
              aria-label={t('discussionSetup.packSeat.assistantCountAria', { seat: seatLabel })}
              data-testid={`pack-builder-debater-assistant-count-${String(index)}`}
              className="grid grid-cols-4 gap-1 rounded-xl border border-[var(--card-border)] bg-[var(--background)] p-1"
            >
              {DISCUSSION_ASSISTANT_COUNTS.map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  aria-pressed={seat.assistantCount === cnt}
                  onClick={() => {
                    onChangeSeat({ assistantCount: cnt });
                  }}
                  className={`cursor-pointer rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                    seat.assistantCount === cnt
                      ? 'bg-[var(--card)] text-[var(--foreground)] shadow-2xs'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {assistantLabel(cnt)}
                </button>
              ))}
            </div>
          </div>

          {seat.assistantCount > 0 ? (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className={FIELD_LABEL_CLASS}>{t('discussionSetup.packSeat.assistantModel')}</span>
                  <select
                    aria-label={t('discussionSetup.packSeat.assistantModelAria', { seat: seatLabel })}
                    data-testid={`pack-builder-debater-assistant-model-${String(index)}`}
                    value={seat.assistantModel.id}
                    onChange={(event) => {
                      const picked = modelCatalog.discussionAssistantModels.find(
                        (item) => item.id === event.target.value,
                      );
                      if (picked !== undefined) {
                        onChangeSeat({ assistantModel: picked, assistantEffect: picked.defaultEffect });
                      }
                    }}
                    className={SELECT_CLASS}
                  >
                    {modelCatalog.discussionAssistantModels.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.displayName}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className={FIELD_LABEL_CLASS}>{t('discussionSetup.packSeat.assistantEffort')}</span>
                  <select
                    aria-label={t('discussionSetup.packSeat.assistantEffortAria', { seat: seatLabel })}
                    data-testid={`pack-builder-debater-assistant-effect-${String(index)}`}
                    value={seat.assistantEffect}
                    onChange={(event) => {
                      onChangeSeat({ assistantEffect: event.target.value });
                    }}
                    className={SELECT_CLASS}
                  >
                    {seat.assistantModel.effects.map((eff) => (
                      <option key={eff} value={eff}>
                        {formatNativeEffectTitle(eff)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <DiscussionSeatSkillTextarea
                label={t('discussionSetup.packSeat.assistantSkills')}
                scopeHint={t('discussionSetup.packSeat.assistantSkillsHint')}
                placeholder="$source-check"
                ariaLabel={t('discussionSetup.packSeat.assistantSkillsAria', { seat: seatLabel })}
                testId={`pack-builder-debater-assistant-skills-${String(index)}`}
                skills={seat.assistantSkills}
                availableSkills={availableSkills}
                skillPackages={skillPackages}
                onChangeSkills={(assistantSkills) => {
                  onChangeSeat({ assistantSkills });
                }}
              />
            </div>
          ) : null}

          <DiscussionSeatSkillTextarea
            label={t('discussionSetup.packSeat.skills')}
            scopeHint={t('discussionSetup.packSeat.skillsHint')}
            placeholder="$counterexample"
            ariaLabel={t('discussionSetup.packSeat.skillsAria', { seat: seatLabel })}
            testId={`pack-builder-debater-skills-${String(index)}`}
            skills={seat.attachedSkills}
            availableSkills={availableSkills}
            skillPackages={skillPackages}
            onChangeSkills={(attachedSkills) => {
              onChangeSeat({ attachedSkills });
            }}
          />
        </div>
      </details>
    </PackSeatShell>
  );
}
