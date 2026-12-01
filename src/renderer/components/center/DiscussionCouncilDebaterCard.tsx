import { useMemo, useState, type ReactElement } from 'react';
import type { DiscussionPersonaItem } from '../../api/types';
import type { ModelAvailability } from '../../config/modelAvailability';
import {
  DISCUSSION_ASSISTANT_MODELS,
  formatNativeEffectTitle,
  type BenchmarkModelSpec,
} from '../../config/modelCatalog';
import { AlertIcon, CloseIcon } from '../icons/MonolineIcons';
import { DiscussionCouncilEffectBar } from './DiscussionCouncilEffectBar';
import { DiscussionModelPicker } from './DiscussionModelPicker';
import {
  DISCUSSION_ASSISTANT_COUNTS,
  type DiscussionAssistantCount,
  type DiscussionSeatAssistantConfig,
} from './discussionAssistantConfig';

export interface DiscussionCouncilDebaterCardProps {
  readonly seatKey: string;
  readonly participantId: string;
  readonly pickerLabel: string;
  readonly displayName: string;
  readonly editableName: boolean;
  readonly removable: boolean;
  readonly model: BenchmarkModelSpec;
  readonly selectedEffect: string;
  readonly personaId: string | null;
  readonly allPersonas: readonly DiscussionPersonaItem[];
  readonly filteredDebaterPersonas: readonly DiscussionPersonaItem[];
  readonly assistantConfig: DiscussionSeatAssistantConfig;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly onChangeDisplayName?: ((name: string) => void) | undefined;
  readonly onRemove?: (() => void) | undefined;
  readonly onChangeModel: (model: BenchmarkModelSpec) => void;
  readonly onChangeEffect: (effect: string) => void;
  readonly onChangePersona: (personaId: string | null) => void;
  readonly onChangeAssistantCount: (count: DiscussionAssistantCount) => void;
  readonly onChangeAssistantModel: (model: BenchmarkModelSpec) => void;
  readonly onChangeAssistantEffect: (effect: string) => void;
}

const ASSISTANT_COUNT_LABELS: Readonly<Record<DiscussionAssistantCount, string>> = {
  0: '0명(없음)',
  1: '1명',
  2: '2명',
  3: '3명',
};

function buildDebaterPersonaOptions(
  allPersonas: readonly DiscussionPersonaItem[],
  filtered: readonly DiscussionPersonaItem[],
  selectedId: string | null,
): readonly DiscussionPersonaItem[] {
  if (selectedId === null || filtered.some((item) => item.personaId === selectedId)) {
    return filtered;
  }
  const selected = allPersonas.find((item) => item.personaId === selectedId);
  return selected !== undefined ? [selected, ...filtered] : filtered;
}

function DebaterAssistantSection({
  seatKey,
  pickerLabel,
  config,
  availabilityMap,
  onChangeCount,
  onChangeModel,
  onChangeEffect,
}: {
  readonly seatKey: string;
  readonly pickerLabel: string;
  readonly config: DiscussionSeatAssistantConfig;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly onChangeCount: (count: DiscussionAssistantCount) => void;
  readonly onChangeModel: (model: BenchmarkModelSpec) => void;
  readonly onChangeAssistantEffect?: undefined;
  readonly onChangeEffect: (effect: string) => void;
}): ReactElement {
  return (
    <div className="space-y-1.5 border-t border-[var(--debate-border)]/65 pt-2">
      <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">
        탐색 조수 (발언권 없음)
      </span>

      <div
        role="group"
        aria-label={`${pickerLabel} 탐색 조수 인원`}
        data-testid={`discussion-seat-assistant-count-${seatKey}`}
        className="flex items-center gap-1 rounded-xl border border-[var(--debate-border)] bg-[var(--card)]/85 p-1"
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
              className={`min-w-0 flex-1 cursor-pointer whitespace-nowrap rounded-lg px-1.5 py-1 text-center text-[11px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--link)] ${
                isSelected
                  ? 'bg-[var(--debate-ink)] font-semibold text-[var(--card)]'
                  : 'font-medium text-[var(--debate-muted)] hover:bg-[var(--secondary)] hover:text-[var(--debate-ink)]'
              }`}
            >
              {ASSISTANT_COUNT_LABELS[option]}
            </button>
          );
        })}
      </div>

      {config.count > 0 ? (
        <div
          data-testid={`discussion-seat-assistant-panel-${seatKey}`}
          className="space-y-2 rounded-xl border border-[var(--debate-border)]/85 bg-[var(--card)]/75 p-2"
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[var(--debate-ink)]">
                조수 모델 (교차 프로바이더 허용)
              </span>
              <span className="font-mono text-[11px] text-[var(--debate-muted)]">
                {config.model.provider === 'codex' ? 'Codex' : 'AGY'}
              </span>
            </div>

            <div
              role="group"
              aria-label={`${pickerLabel} 조수 모델 선택`}
              data-testid={`discussion-seat-assistant-model-list-${seatKey}`}
              className="grid grid-cols-2 gap-1"
            >
              {DISCUSSION_ASSISTANT_MODELS.map((candidate) => {
                const isSelected = config.model.id === candidate.id;
                const avail = availabilityMap?.get(candidate.id);
                const unusable = avail !== undefined && !avail.usable;
                return (
                  <button
                    key={candidate.id}
                    type="button"
                    aria-pressed={isSelected}
                    data-testid={`discussion-seat-assistant-model-${seatKey}-${candidate.id}`}
                    onClick={() => {
                      onChangeModel(candidate);
                    }}
                    className={`flex min-w-0 cursor-pointer items-center justify-between gap-1 rounded-lg border px-2 py-1 text-left text-[11px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--link)] ${
                      isSelected
                        ? 'border-[var(--debate-ink)] bg-[var(--debate-ink)] font-semibold text-[var(--card)]'
                        : unusable
                          ? 'border-[var(--error)]/30 bg-[var(--error-soft)]/50 text-[var(--muted-foreground)] hover:text-[var(--debate-ink)]'
                          : 'border-[var(--debate-border)] bg-[var(--card)] text-[var(--debate-ink)] hover:bg-[var(--secondary)]'
                    }`}
                  >
                    <span className="truncate">{candidate.displayName}</span>
                    <span
                      className={`shrink-0 font-mono text-[11px] ${
                        isSelected ? 'text-[var(--card)]/75' : 'text-[var(--debate-muted)]'
                      }`}
                    >
                      {candidate.provider === 'codex' ? 'CDX' : 'AGY'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-medium text-[var(--debate-muted)]">
              조수 추론 강도
            </span>
            <div
              role="group"
              aria-label={`${pickerLabel} 조수 추론 강도`}
              data-testid={`discussion-seat-assistant-effect-${seatKey}`}
              className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--debate-border)] bg-[var(--card)]/90 p-1"
            >
              {config.model.effects.map((eff) => {
                const isSelected = config.effect === eff;
                return (
                  <button
                    key={eff}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      onChangeEffect(eff);
                    }}
                    className={`min-w-0 flex-1 cursor-pointer rounded-lg px-1.5 py-0.5 font-mono text-[11px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--link)] ${
                      isSelected
                        ? 'bg-[var(--debate-ink)] font-semibold text-[var(--card)]'
                        : 'font-medium text-[var(--debate-muted)] hover:bg-[var(--secondary)] hover:text-[var(--debate-ink)]'
                    }`}
                  >
                    {formatNativeEffectTitle(eff)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function DiscussionCouncilDebaterCard({
  seatKey,
  participantId,
  pickerLabel,
  displayName,
  editableName,
  removable,
  model,
  selectedEffect,
  personaId,
  allPersonas,
  filteredDebaterPersonas,
  assistantConfig,
  availabilityMap,
  onChangeDisplayName,
  onRemove,
  onChangeModel,
  onChangeEffect,
  onChangePersona,
  onChangeAssistantCount,
  onChangeAssistantModel,
  onChangeAssistantEffect,
}: DiscussionCouncilDebaterCardProps): ReactElement {
  const [effectBurstKey, setEffectBurstKey] = useState(0);
  const personaOptions = useMemo(
    () => buildDebaterPersonaOptions(allPersonas, filteredDebaterPersonas, personaId),
    [allPersonas, filteredDebaterPersonas, personaId],
  );
  const seatAvailability = availabilityMap?.get(model.id);
  const isBlocked = seatAvailability !== undefined && !seatAvailability.usable;
  const isUltra = selectedEffect === 'ultra';
  const isExtra = selectedEffect === 'extra';
  const triggerTone = isUltra ? 'ultra-trigger-pill' : isExtra ? 'extra-trigger-pill' : '';
  const cardTestId =
    seatKey === 'a' || seatKey === 'b'
      ? `discussion-seat-${seatKey}`
      : `discussion-roster-seat-${participantId}`;

  return (
    <div
      data-testid={cardTestId}
      data-speaking="false"
      data-ultra={isUltra ? 'true' : 'false'}
      data-extra={isExtra ? 'true' : 'false'}
      className={`debate-harmony-card relative flex flex-col gap-2.5 rounded-2xl border p-3.5 transition-colors duration-200 ${triggerTone}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="shrink-0 rounded-lg border border-[var(--debate-border)] bg-[var(--card)]/90 px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--debate-ink)]">
            {participantId}
          </span>
          {editableName && onChangeDisplayName !== undefined ? (
            <input
              type="text"
              aria-label={`${participantId} 표시 이름`}
              value={displayName}
              onChange={(event) => {
                onChangeDisplayName(event.target.value);
              }}
              className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 text-xs font-semibold text-[var(--foreground)] hover:border-[var(--border)] focus:border-[var(--border)] focus:bg-[var(--background)] focus:outline-none"
            />
          ) : (
            <span className="truncate text-xs font-semibold text-[var(--foreground)]">
              {pickerLabel}
            </span>
          )}
        </div>

        {removable && onRemove !== undefined ? (
          <button
            type="button"
            data-testid={`discussion-remove-debater-${participantId}`}
            aria-label={`${displayName} 좌석 제거`}
            onClick={onRemove}
            className="shrink-0 cursor-pointer rounded-full p-1 text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
          >
            <CloseIcon className="size-3.5" />
          </button>
        ) : (
          <span className="shrink-0 text-[11px] font-medium text-[var(--debate-muted)]">
            토론자
          </span>
        )}
      </div>

      <div className="space-y-1.5">
        <DiscussionModelPicker
          label={pickerLabel}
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
            data-testid={`discussion-seat-blocked-${seatKey}`}
            className="flex items-start gap-1.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--error)]"
          >
            <AlertIcon className="mt-0.5 size-3.5 shrink-0" />
            <span className="min-w-0 leading-snug">{seatAvailability.reasonText}</span>
          </div>
        ) : null}
      </div>

      <DiscussionCouncilEffectBar
        seatLabel={pickerLabel}
        effectTestIdSuffix={seatKey}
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

      <label className="space-y-1">
        <span className="block text-[11px] font-medium text-[var(--muted-foreground)]">
          페르소나 관점
        </span>
        <select
          aria-label={`${participantId} 페르소나`}
          data-testid={`discussion-roster-seat-persona-${participantId}`}
          value={personaId ?? ''}
          onChange={(event) => {
            onChangePersona(event.target.value.length > 0 ? event.target.value : null);
          }}
          className="w-full rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:border-[var(--link)] focus:outline-none"
        >
          <option value="">기본 관점 (페르소나 미지정)</option>
          {personaOptions.map((persona) => (
            <option key={persona.personaId} value={persona.personaId}>
              {persona.displayName}
            </option>
          ))}
        </select>
      </label>

      <DebaterAssistantSection
        seatKey={seatKey}
        pickerLabel={pickerLabel}
        config={assistantConfig}
        availabilityMap={availabilityMap}
        onChangeCount={onChangeAssistantCount}
        onChangeModel={onChangeAssistantModel}
        onChangeEffect={onChangeAssistantEffect}
      />
    </div>
  );
}
