import { useMemo, useState, type ReactElement } from 'react';
import type { DiscussionPersonaItem, ModeratorSystemPromptItem } from '../../api/types';
import type { ModelAvailability } from '../../config/modelAvailability';
import type { BenchmarkModelSpec } from '../../config/modelCatalog';
import { AlertIcon, CheckIcon, ProfilesIcon, ShieldIcon } from '../icons/MonolineIcons';
import { DiscussionCouncilEffectBar } from './DiscussionCouncilEffectBar';
import { DiscussionModelPicker } from './DiscussionModelPicker';
import { BUILTIN_MODERATOR_PROMPT_FALLBACKS } from './discussionMultipartyConfig';

export interface DiscussionCouncilModeratorCardProps {
  readonly model: BenchmarkModelSpec;
  readonly selectedEffect: string;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly moderatorPrompts: readonly ModeratorSystemPromptItem[];
  readonly selectedModeratorPromptId: string;
  readonly onSelectModeratorPrompt: (promptId: string) => void;
  readonly personas: readonly DiscussionPersonaItem[];
  readonly moderatorPersonaId: string | null;
  readonly onChangeModeratorPersona: (personaId: string | null) => void;
  readonly moderatorSkillIds: readonly string[];
  readonly totalSkillBindings: number;
  readonly onChangeModel: (model: BenchmarkModelSpec) => void;
  readonly onChangeEffect: (effect: string) => void;
  readonly onOpenPersonaSettings?: (() => void) | undefined;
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

function ModeratorProtocolSelector({
  promptCatalog,
  activePrompt,
  onSelectPrompt,
}: {
  readonly promptCatalog: readonly ModeratorSystemPromptItem[];
  readonly activePrompt: ModeratorSystemPromptItem | undefined;
  readonly onSelectPrompt: (promptId: string) => void;
}): ReactElement {
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
          진행 규약 (중재자 전용 시스템 프롬프트)
        </span>
        {activePrompt !== undefined ? (
          <span className="rounded-lg bg-[var(--secondary)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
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
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                selected
                  ? 'border-[var(--link)]/45 bg-[var(--link-soft)] text-[var(--foreground)]'
                  : 'border-[var(--card-border)] bg-[var(--sidebar)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              {selected ? <CheckIcon className="size-3 shrink-0 text-[var(--link)]" /> : null}
              <span>{prompt.displayName}</span>
            </button>
          );
        })}
      </div>

      {activePrompt !== undefined ? (
        <p className="text-[11px] leading-relaxed text-[var(--muted-foreground)]">
          {activePrompt.description}
        </p>
      ) : null}
    </div>
  );
}

export function DiscussionCouncilModeratorCard({
  model,
  selectedEffect,
  availabilityMap,
  moderatorPrompts,
  selectedModeratorPromptId,
  onSelectModeratorPrompt,
  personas,
  moderatorPersonaId,
  onChangeModeratorPersona,
  moderatorSkillIds,
  totalSkillBindings,
  onChangeModel,
  onChangeEffect,
  onOpenPersonaSettings,
}: DiscussionCouncilModeratorCardProps): ReactElement {
  const [effectBurstKey, setEffectBurstKey] = useState(0);
  const promptCatalog =
    moderatorPrompts.length > 0 ? moderatorPrompts : BUILTIN_MODERATOR_PROMPT_FALLBACKS;
  const activePrompt =
    promptCatalog.find((item) => item.promptId === selectedModeratorPromptId) ?? promptCatalog[0];
  const moderatorPersonas = useMemo(
    () => buildModeratorPersonaOptions(personas, moderatorPersonaId),
    [personas, moderatorPersonaId],
  );

  const seatAvailability = availabilityMap?.get(model.id);
  const isBlocked = seatAvailability !== undefined && !seatAvailability.usable;
  const isUltra = selectedEffect === 'ultra';
  const isExtra = selectedEffect === 'extra';
  const triggerTone = isUltra ? 'ultra-trigger-pill' : isExtra ? 'extra-trigger-pill' : '';

  return (
    <section
      aria-label="중재자 의장 설정"
      data-testid="discussion-seat-moderator"
      data-speaking="false"
      data-ultra={isUltra ? 'true' : 'false'}
      data-extra={isExtra ? 'true' : 'false'}
      className={`debate-harmony-card rounded-2xl border p-4 space-y-3 transition-colors duration-200 ${triggerTone}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--debate-border)]/70 pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--debate-border)] bg-[var(--card)]/90 px-2.5 py-0.5 text-xs font-semibold text-[var(--debate-ink)]">
            <ShieldIcon className="size-3.5 shrink-0 text-[var(--link)]" />
            <span>중재자 · 의장</span>
          </span>
          <span
            data-testid="discussion-seat-assistants-locked-moderator"
            className="inline-flex items-center gap-1 rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)]"
          >
            <ProfilesIcon className="size-3 shrink-0" />
            <span>단독 중재 고정 · 조수 없음</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
            <span>중재자 성향</span>
            <select
              aria-label="중재자 페르소나 선택"
              data-testid="discussion-roster-seat-persona-moderator"
              value={moderatorPersonaId ?? ''}
              onChange={(event) => {
                onChangeModeratorPersona(event.target.value.length > 0 ? event.target.value : null);
              }}
              className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs text-[var(--foreground)] focus:outline-none"
            >
              <option value="">기본 중립 의장</option>
              {moderatorPersonas.map((persona) => (
                <option key={persona.personaId} value={persona.personaId}>
                  {persona.displayName}
                </option>
              ))}
            </select>
          </label>

          {onOpenPersonaSettings !== undefined ? (
            <button
              type="button"
              data-testid="discussion-manage-moderator-prompts-btn"
              onClick={onOpenPersonaSettings}
              className="cursor-pointer rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] px-2.5 py-1 text-[11px] font-medium text-[var(--link)] transition-colors hover:bg-[var(--secondary)]"
            >
              규약·페르소나 편집
            </button>
          ) : null}
        </div>
      </div>

      <ModeratorProtocolSelector
        promptCatalog={promptCatalog}
        activePrompt={activePrompt}
        onSelectPrompt={onSelectModeratorPrompt}
      />

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">
        <div className="space-y-1.5">
          <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">
            중재 모델 선택
          </span>
          <DiscussionModelPicker
            label="중재자"
            model={model}
            disabled={false}
            availabilityMap={availabilityMap}
            onChange={(nextModel) => {
              onChangeModel(nextModel);
              if (nextModel.defaultEffect === 'ultra' || nextModel.defaultEffect === 'extra') {
                setEffectBurstKey((prev) => prev + 1);
              }
            }}
          />
          {isBlocked && seatAvailability.reasonText !== null ? (
            <div
              role="status"
              data-testid="discussion-seat-blocked-moderator"
              className="flex items-start gap-1.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--error)]"
            >
              <AlertIcon className="mt-0.5 size-3.5 shrink-0" />
              <span className="min-w-0 leading-snug">{seatAvailability.reasonText}</span>
            </div>
          ) : null}
        </div>

        <DiscussionCouncilEffectBar
          seatLabel="중재자"
          effectTestIdSuffix="moderator"
          effects={model.effects}
          selectedEffect={selectedEffect}
          disabled={false}
          effectBurstKey={effectBurstKey}
          onSelectEffect={(eff) => {
            onChangeEffect(eff);
            if (eff === 'ultra' || eff === 'extra') {
              setEffectBurstKey((prev) => prev + 1);
            }
          }}
        />
      </div>

      {moderatorSkillIds.length > 0 || totalSkillBindings > 32 ? (
        <div className="space-y-1 border-t border-[var(--card-border)]/70 pt-2">
          {moderatorSkillIds.length > 0 ? (
            <div
              data-testid="discussion-setup-moderator-only-skills"
              className="flex flex-wrap items-center gap-1 text-[11px]"
            >
              <span className="text-[var(--muted-foreground)]">중재자 전용 스킬:</span>
              {moderatorSkillIds.map((skillId) => (
                <span
                  key={skillId}
                  className="rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
                >
                  ${skillId}
                </span>
              ))}
            </div>
          ) : null}

          {totalSkillBindings > 32 ? (
            <p
              role="alert"
              data-testid="discussion-skill-limit-warning"
              className="text-[11px] font-medium text-[var(--error)]"
            >
              토론 스킬 결합 수({String(totalSkillBindings)}개)가 상한(32개)을 초과했습니다. 시작 전에 줄여 주세요.
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
