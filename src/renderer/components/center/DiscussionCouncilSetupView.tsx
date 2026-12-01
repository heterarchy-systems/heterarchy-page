import { useMemo, useState, type ReactElement } from 'react';
import type { DiscussionPersonaItem, ModeratorSystemPromptItem } from '../../api/types';
import type { ModelAvailability, QuotaGroupSummary } from '../../config/modelAvailability';
import type { BenchmarkModelSpec } from '../../config/modelCatalog';
import {
  AlertIcon,
  CheckIcon,
  DiscussionIcon,
  FolderClosedIcon,
  PlusIcon,
  ProfilesIcon,
  RefreshIcon,
  WebSearchScanIcon,
} from '../icons/MonolineIcons';
import { DiscussionCouncilDebaterCard } from './DiscussionCouncilDebaterCard';
import { DiscussionCouncilModeratorCard } from './DiscussionCouncilModeratorCard';
import type {
  DiscussionAssistantCount,
  DiscussionAssistantsMap,
  DiscussionDebaterRole,
} from './discussionAssistantConfig';
import {
  MAX_DEBATER_COUNT,
  MIN_DEBATER_COUNT,
  RECOMMENDED_MAX_DEBATER_COUNT,
  computeDiscussionBudgetPreview,
  type DiscussionRosterDebaterDraft,
} from './discussionMultipartyConfig';
import { extractPersonaCategories, matchesPersonaCategory } from './personaCategoryHelpers';
import type { DiscussionHarnessTemplate, DiscussionParticipantRole } from './runDiscussion';

const MAX_ROUND_OPTIONS = [2, 3, 4, 5, 6] as const;

export interface DiscussionCouncilSetupViewProps {
  readonly activeWorkspaceName: string | null | undefined;
  readonly activeWorkspacePath: string | null;
  readonly harness: DiscussionHarnessTemplate | null;
  readonly harnessError: string | null;
  readonly hasDiscussionClient: boolean;
  readonly selectedPresetId: string | null;
  readonly effectiveMaxRounds: number;
  readonly enableWebSearch: boolean;
  readonly webSearchBurstKey: number;
  readonly onSelectPreset: (presetId: string, defaultMaxRounds: number) => void;
  readonly onSelectMaxRounds: (rounds: number) => void;
  readonly onToggleWebSearch: () => void;
  readonly onRetryHarness: () => void;
  readonly hasKnownAvailability: boolean;
  readonly quotaSummaries: readonly QuotaGroupSummary[];
  readonly quotaBusy: boolean;
  readonly hasBlockedSeats: boolean;
  readonly onAutoReplaceBlockedSeats: () => void;
  readonly onRefreshAvailability?: (() => void) | undefined;
  readonly triadPersonas: readonly DiscussionPersonaItem[];
  readonly selectedTriadPersonaId: string | null;
  readonly onApplyTriadPersona: (triad: DiscussionPersonaItem) => void;
  readonly onOpenPersonaSettings?: (() => void) | undefined;
  readonly moderatorPrompts: readonly ModeratorSystemPromptItem[];
  readonly selectedModeratorPromptId: string;
  readonly onSelectModeratorPrompt: (promptId: string) => void;
  readonly moderatorSkillIds: readonly string[];
  readonly commonSkillCount: number;
  readonly personas: readonly DiscussionPersonaItem[];
  readonly moderatorPersonaId: string | null;
  readonly seatAPersonaId: string | null;
  readonly seatBPersonaId: string | null;
  readonly onChangeCoreSeatPersona: (
    seatId: 'moderator' | 'seat-1' | 'seat-2',
    personaId: string | null,
  ) => void;
  readonly models: Readonly<Record<DiscussionParticipantRole, BenchmarkModelSpec>>;
  readonly effects: Readonly<Record<DiscussionParticipantRole, string>>;
  readonly assistants: DiscussionAssistantsMap;
  readonly availabilityMap: ReadonlyMap<string, ModelAvailability>;
  readonly onChangeSeatModel: (role: DiscussionParticipantRole, model: BenchmarkModelSpec) => void;
  readonly onChangeSeatEffect: (role: DiscussionParticipantRole, effect: string) => void;
  readonly onChangeSeatAssistantCount: (
    role: DiscussionDebaterRole,
    count: DiscussionAssistantCount,
  ) => void;
  readonly onChangeSeatAssistantModel: (
    role: DiscussionDebaterRole,
    model: BenchmarkModelSpec,
  ) => void;
  readonly onChangeSeatAssistantEffect: (role: DiscussionDebaterRole, effect: string) => void;
  readonly extraDebaters: readonly DiscussionRosterDebaterDraft[];
  readonly onAddDebater: () => void;
  readonly onRemoveDebater: (participantId: string) => void;
  readonly onUpdateExtraDebater: (
    participantId: string,
    patch: Partial<DiscussionRosterDebaterDraft>,
  ) => void;
  readonly totalCallBudgetOverride: number | null;
  readonly onChangeTotalCallBudget: (value: number | null) => void;
}

function filterDebaterPersonas(
  personas: readonly DiscussionPersonaItem[],
  category: string,
): readonly DiscussionPersonaItem[] {
  return personas.filter((item) => {
    const scopeOk =
      item.roleScope === 'debater' ||
      item.roleScope === 'any' ||
      item.roleScope === 'a' ||
      item.roleScope === 'b';
    return scopeOk && matchesPersonaCategory(item, category);
  });
}

function resolveQuotaChipTone(item: QuotaGroupSummary): {
  readonly tone: string;
  readonly dot: string;
} {
  if (!item.usable) {
    return {
      tone: 'border-[var(--error)]/35 bg-[var(--error-soft)] text-[var(--error)]',
      dot: 'bg-[var(--error)]',
    };
  }
  if (item.status === 'low') {
    return {
      tone: 'border-[var(--warning)]/35 bg-[var(--warning-soft)] text-[var(--warning)]',
      dot: 'bg-[var(--warning)]',
    };
  }
  if (item.status === 'available') {
    return {
      tone: 'border-[var(--success)]/30 bg-[var(--success-soft)] text-[var(--success)]',
      dot: 'bg-[var(--success)]',
    };
  }
  return {
    tone: 'border-[var(--card-border)] bg-[var(--sidebar)] text-[var(--muted-foreground)]',
    dot: 'bg-[var(--muted-foreground)]',
  };
}

function CouncilCommandHeader({ props }: { readonly props: DiscussionCouncilSetupViewProps }): ReactElement {
  const {
    activeWorkspaceName,
    harness,
    selectedPresetId,
    effectiveMaxRounds,
    enableWebSearch,
    webSearchBurstKey,
    onSelectPreset,
    onSelectMaxRounds,
    onToggleWebSearch,
    hasKnownAvailability,
    quotaSummaries,
    quotaBusy,
    hasBlockedSeats,
    onAutoReplaceBlockedSeats,
    onRefreshAvailability,
    triadPersonas,
    selectedTriadPersonaId,
    onApplyTriadPersona,
    onOpenPersonaSettings,
  } = props;

  return (
    <div className="space-y-2.5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="debate-harmony-badge-icon flex size-9 shrink-0 items-center justify-center rounded-2xl border">
            <DiscussionIcon className="size-4" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-semibold tracking-tight text-[var(--foreground)]">
                토론실
              </h1>
              {activeWorkspaceName != null && activeWorkspaceName.trim().length > 0 ? (
                <span
                  data-testid="discussion-workspace-chip"
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--debate-border)] bg-[var(--sidebar)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--debate-muted)]"
                >
                  <FolderClosedIcon className="size-3 shrink-0" />
                  <span>{activeWorkspaceName}</span>
                </span>
              ) : null}
            </div>
            <p className="text-xs text-[var(--muted-foreground)]">
              의장 1명과 원탁 토론자(2~8명)를 한 테이블에서 구성하고 독립 발제·교차 검증을 진행합니다.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {harness !== null && harness.presets.length > 0 ? (
            <div
              data-testid="discussion-preset-selector"
              className="flex flex-wrap items-center gap-1 rounded-2xl border border-[var(--debate-border)] bg-[var(--card)]/90 p-1"
            >
              {harness.presets.map((preset) => {
                const isSelected = (selectedPresetId ?? harness.activePresetId) === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`discussion-preset-${preset.id}`}
                    aria-pressed={isSelected}
                    title={preset.description}
                    onClick={() => {
                      onSelectPreset(preset.id, preset.defaultMaxRounds);
                    }}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                      isSelected
                        ? 'bg-[var(--secondary)] text-[var(--foreground)] shadow-xs'
                        : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    <span>{preset.displayName}</span>
                    <span className="font-mono text-[11px] opacity-75 tabular-nums">
                      {String(preset.defaultMaxRounds)}R
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}

          <div
            role="group"
            aria-label="최대 라운드 수"
            data-testid="discussion-max-rounds-selector"
            className="flex items-center gap-1 rounded-2xl border border-[var(--debate-border)] bg-[var(--card)]/90 p-1"
          >
            <span className="px-2 text-[11px] font-medium text-[var(--muted-foreground)]">
              라운드
            </span>
            {MAX_ROUND_OPTIONS.map((rounds) => {
              const selected = effectiveMaxRounds === rounds;
              return (
                <button
                  key={rounds}
                  type="button"
                  data-testid={`discussion-max-rounds-${String(rounds)}`}
                  aria-pressed={selected}
                  onClick={() => {
                    onSelectMaxRounds(rounds);
                  }}
                  className={`cursor-pointer rounded-xl px-2 py-1 font-mono text-[11px] font-semibold tabular-nums transition-colors duration-150 ${
                    selected
                      ? 'bg-[var(--secondary)] text-[var(--foreground)] shadow-xs'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {String(rounds)}R
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-testid="discussion-web-search-toggle"
            data-active={enableWebSearch ? 'true' : 'false'}
            data-burst={webSearchBurstKey > 0 ? 'true' : 'false'}
            aria-pressed={enableWebSearch}
            title={
              enableWebSearch
                ? '웹 검색 허용 켜짐 — 실시간 외부 웹 문서·최신 근거 탐색 허용'
                : '웹 검색 허용 꺼짐 — 로컬 코드베이스 및 내부 지식만 참조'
            }
            onClick={onToggleWebSearch}
            className="web-search-pill inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full border py-1.5 pr-2.5 pl-3 text-xs font-semibold"
          >
            <WebSearchScanIcon
              className="size-4 shrink-0"
              active={enableWebSearch}
              burstKey={webSearchBurstKey}
            />
            <span>웹 검색 허용</span>
            <span
              aria-hidden="true"
              data-testid="discussion-web-search-state-badge"
              className="inline-flex items-center gap-1.5 pl-0.5"
            >
              <span
                className={`font-mono text-[11px] font-semibold tabular-nums ${
                  enableWebSearch ? 'text-[var(--link)]' : 'text-[var(--muted-foreground)]'
                }`}
              >
                {enableWebSearch ? 'ON' : 'OFF'}
              </span>
              <span className="web-search-switch-track inline-flex h-4 w-7 items-center rounded-full border p-0.5">
                <span className="web-search-switch-thumb size-2.5 rounded-full" />
              </span>
            </span>
          </button>
        </div>
      </header>

      {hasKnownAvailability || triadPersonas.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--debate-border)]/80 bg-[var(--card)]/75 px-3 py-1.5">
          {hasKnownAvailability ? (
            <div
              data-testid="discussion-quota-summary-bar"
              className="flex flex-wrap items-center gap-1.5"
            >
              <span className="text-[11px] font-medium text-[var(--debate-muted)]">가용 한도</span>
              {quotaSummaries.map((item) => {
                const { tone, dot } = resolveQuotaChipTone(item);
                return (
                  <span
                    key={item.group}
                    data-testid={`discussion-quota-chip-${item.group}`}
                    data-usable={item.usable ? 'true' : 'false'}
                    title={item.resetLabel ?? undefined}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums ${tone}`}
                  >
                    <span className={`size-1.5 rounded-full ${dot}`} />
                    <span>{item.label}</span>
                    <span>{item.badgeLabel}</span>
                  </span>
                );
              })}
              {hasBlockedSeats ? (
                <button
                  type="button"
                  data-testid="discussion-auto-replace-blocked-btn"
                  onClick={onAutoReplaceBlockedSeats}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--error)]/35 bg-[var(--error-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--error)] transition-colors hover:opacity-85"
                >
                  <span>가능한 모델로 교체</span>
                </button>
              ) : null}
              {onRefreshAvailability !== undefined ? (
                <button
                  type="button"
                  aria-label="모델 한도 새로고침"
                  disabled={quotaBusy}
                  onClick={onRefreshAvailability}
                  className="inline-flex size-6 cursor-pointer items-center justify-center rounded-lg border border-[var(--card-border)] bg-[var(--sidebar)] text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
                >
                  <RefreshIcon
                    className={
                      quotaBusy
                        ? 'size-3 animate-spin motion-reduce:animate-none'
                        : 'size-3'
                    }
                  />
                </button>
              ) : null}
            </div>
          ) : (
            <span />
          )}

          {triadPersonas.length > 0 ? (
            <div
              data-testid="discussion-triad-persona-bar"
              className="flex flex-wrap items-center gap-1.5"
            >
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--debate-muted)]">
                <ProfilesIcon className="size-3 shrink-0" />
                <span>빠른 역할 팩</span>
              </span>
              {triadPersonas.map((triad) => {
                const activeTriad = selectedTriadPersonaId === triad.personaId;
                return (
                  <button
                    key={triad.personaId}
                    type="button"
                    data-testid={`discussion-triad-persona-${triad.personaId}`}
                    aria-pressed={activeTriad}
                    title={triad.description}
                    onClick={() => {
                      onApplyTriadPersona(triad);
                    }}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                      activeTriad
                        ? 'border-[var(--link)]/45 bg-[var(--link-soft)] text-[var(--foreground)]'
                        : 'border-[var(--card-border)] bg-[var(--sidebar)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    {activeTriad ? (
                      <CheckIcon className="size-3 shrink-0 text-[var(--link)]" />
                    ) : null}
                    <span>{triad.displayName}</span>
                  </button>
                );
              })}
              {onOpenPersonaSettings !== undefined ? (
                <button
                  type="button"
                  data-testid="discussion-open-persona-settings-btn"
                  onClick={onOpenPersonaSettings}
                  className="cursor-pointer pl-1 text-[11px] font-medium text-[var(--link)] hover:underline"
                >
                  페르소나 설정
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function DiscussionCouncilSetupView(props: DiscussionCouncilSetupViewProps): ReactElement {
  const {
    activeWorkspacePath,
    harnessError,
    hasDiscussionClient,
    onRetryHarness,
    moderatorPrompts,
    selectedModeratorPromptId,
    onSelectModeratorPrompt,
    moderatorSkillIds,
    commonSkillCount,
    personas,
    moderatorPersonaId,
    seatAPersonaId,
    seatBPersonaId,
    onChangeCoreSeatPersona,
    models,
    effects,
    assistants,
    availabilityMap,
    onChangeSeatModel,
    onChangeSeatEffect,
    onChangeSeatAssistantCount,
    onChangeSeatAssistantModel,
    onChangeSeatAssistantEffect,
    extraDebaters,
    onAddDebater,
    onRemoveDebater,
    onUpdateExtraDebater,
    totalCallBudgetOverride,
    onChangeTotalCallBudget,
    onOpenPersonaSettings,
  } = props;

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const categories = useMemo(() => extractPersonaCategories(personas), [personas]);
  const debaterPersonas = useMemo(
    () => filterDebaterPersonas(personas, selectedCategory),
    [personas, selectedCategory],
  );

  const totalDebaters = 2 + extraDebaters.length;
  const budget = computeDiscussionBudgetPreview(totalDebaters, totalCallBudgetOverride);
  const canAddMore = totalDebaters < MAX_DEBATER_COUNT;
  const hasWorkspace = activeWorkspacePath !== null && activeWorkspacePath.trim().length > 0;
  const totalSkillBindings =
    commonSkillCount +
    moderatorSkillIds.length +
    extraDebaters.reduce((acc, seat) => acc + seat.attachedSkills.length, 0);

  return (
    <div className="space-y-3">
      <CouncilCommandHeader props={props} />

      {harnessError !== null && hasDiscussionClient ? (
        <div
          role="alert"
          data-testid="discussion-harness-error"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--error)]/35 bg-[var(--error-soft)] px-3.5 py-2 text-xs text-[var(--error)]"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <AlertIcon className="size-4 shrink-0" />
            <span>{harnessError}</span>
          </span>
          <button
            type="button"
            onClick={onRetryHarness}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--error)]/40 px-2.5 py-1 text-[11px] font-semibold hover:opacity-85"
          >
            <RefreshIcon className="size-3" />
            <span>다시 불러오기</span>
          </button>
        </div>
      ) : null}

      <DiscussionCouncilModeratorCard
        model={models.moderator}
        selectedEffect={effects.moderator}
        availabilityMap={availabilityMap}
        moderatorPrompts={moderatorPrompts}
        selectedModeratorPromptId={selectedModeratorPromptId}
        onSelectModeratorPrompt={onSelectModeratorPrompt}
        personas={personas}
        moderatorPersonaId={moderatorPersonaId}
        onChangeModeratorPersona={(personaId) => {
          onChangeCoreSeatPersona('moderator', personaId);
        }}
        moderatorSkillIds={moderatorSkillIds}
        totalSkillBindings={totalSkillBindings}
        onChangeModel={(model) => {
          onChangeSeatModel('moderator', model);
        }}
        onChangeEffect={(effect) => {
          onChangeSeatEffect('moderator', effect);
        }}
        onOpenPersonaSettings={onOpenPersonaSettings}
      />

      {/* Subtle Chairman-to-Council Stem */}
      <div aria-hidden="true" className="flex justify-center">
        <div className="h-3 w-px bg-[var(--debate-border)]" />
      </div>

      {/* Unified Equal Debater Council Table */}
      <section
        aria-label="다자 원탁 토론자 구성"
        data-testid="discussion-roster-panel"
        className="space-y-3 rounded-2xl border border-[var(--debate-border)]/80 bg-[var(--card)]/70 p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--card-border)]/70 pb-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <ProfilesIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
            <span className="text-xs font-semibold text-[var(--foreground)]">
              원탁 토론자 패널 · 토론자{' '}
              <strong
                data-testid="discussion-debater-count"
                className="font-mono text-[var(--foreground)] tabular-nums"
              >
                {String(totalDebaters)}
              </strong>
              명 + 중재자 1명
            </span>
            <span className="text-[11px] text-[var(--muted-foreground)]">
              ({String(MIN_DEBATER_COUNT)}~{String(RECOMMENDED_MAX_DEBATER_COUNT)}명 권장 · 최대{' '}
              {String(MAX_DEBATER_COUNT)}명)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {personas.length > 0 && categories.length > 0 ? (
              <div
                data-testid="discussion-setup-persona-categories"
                className="flex flex-wrap items-center gap-1 rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={selectedCategory === 'all'}
                  onClick={() => {
                    setSelectedCategory('all');
                  }}
                  className={`cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    selectedCategory === 'all'
                      ? 'bg-[var(--secondary)] text-[var(--foreground)]'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  전체 카테고리
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={selectedCategory === cat}
                    onClick={() => {
                      setSelectedCategory(cat);
                    }}
                    className={`cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      selectedCategory === cat
                        ? 'bg-[var(--secondary)] text-[var(--foreground)]'
                        : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            ) : null}

            <button
              type="button"
              data-testid="discussion-add-debater-btn"
              disabled={!canAddMore}
              onClick={onAddDebater}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--secondary)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <PlusIcon className="size-3.5 shrink-0" />
              <span>토론자 추가</span>
            </button>
          </div>
        </div>

        <div data-testid="discussion-triad-stage" className="@container">
          <div
            data-testid="discussion-debater-grid"
            className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 @2xl:items-start"
          >
            <DiscussionCouncilDebaterCard
              seatKey="a"
              participantId="seat-1"
              pickerLabel="참가자 A"
              displayName="참가자 A"
              editableName={false}
              removable={false}
              model={models.a}
              selectedEffect={effects.a}
              personaId={seatAPersonaId}
              allPersonas={personas}
              filteredDebaterPersonas={debaterPersonas}
              assistantConfig={assistants.a}
              availabilityMap={availabilityMap}
              onChangeModel={(model) => {
                onChangeSeatModel('a', model);
              }}
              onChangeEffect={(effect) => {
                onChangeSeatEffect('a', effect);
              }}
              onChangePersona={(personaId) => {
                onChangeCoreSeatPersona('seat-1', personaId);
              }}
              onChangeAssistantCount={(count) => {
                onChangeSeatAssistantCount('a', count);
              }}
              onChangeAssistantModel={(model) => {
                onChangeSeatAssistantModel('a', model);
              }}
              onChangeAssistantEffect={(effect) => {
                onChangeSeatAssistantEffect('a', effect);
              }}
            />

            <DiscussionCouncilDebaterCard
              seatKey="b"
              participantId="seat-2"
              pickerLabel="참가자 B"
              displayName="참가자 B"
              editableName={false}
              removable={false}
              model={models.b}
              selectedEffect={effects.b}
              personaId={seatBPersonaId}
              allPersonas={personas}
              filteredDebaterPersonas={debaterPersonas}
              assistantConfig={assistants.b}
              availabilityMap={availabilityMap}
              onChangeModel={(model) => {
                onChangeSeatModel('b', model);
              }}
              onChangeEffect={(effect) => {
                onChangeSeatEffect('b', effect);
              }}
              onChangePersona={(personaId) => {
                onChangeCoreSeatPersona('seat-2', personaId);
              }}
              onChangeAssistantCount={(count) => {
                onChangeSeatAssistantCount('b', count);
              }}
              onChangeAssistantModel={(model) => {
                onChangeSeatAssistantModel('b', model);
              }}
              onChangeAssistantEffect={(effect) => {
                onChangeSeatAssistantEffect('b', effect);
              }}
            />

            {extraDebaters.map((seat) => {
              const label =
                seat.displayName.trim().length > 0 ? seat.displayName.trim() : seat.participantId;
              return (
                <DiscussionCouncilDebaterCard
                  key={seat.participantId}
                  seatKey={seat.participantId}
                  participantId={seat.participantId}
                  pickerLabel={label}
                  displayName={seat.displayName}
                  editableName={true}
                  removable={true}
                  model={seat.model}
                  selectedEffect={seat.effect}
                  personaId={seat.personaId}
                  allPersonas={personas}
                  filteredDebaterPersonas={debaterPersonas}
                  assistantConfig={{ ...seat.assistant, count: seat.assistantCount }}
                  availabilityMap={availabilityMap}
                  onChangeDisplayName={(displayName) => {
                    onUpdateExtraDebater(seat.participantId, { displayName });
                  }}
                  onRemove={() => {
                    onRemoveDebater(seat.participantId);
                  }}
                  onChangeModel={(model) => {
                    onUpdateExtraDebater(seat.participantId, {
                      model,
                      effect: model.defaultEffect,
                    });
                  }}
                  onChangeEffect={(effect) => {
                    onUpdateExtraDebater(seat.participantId, { effect });
                  }}
                  onChangePersona={(personaId) => {
                    onUpdateExtraDebater(seat.participantId, { personaId });
                  }}
                  onChangeAssistantCount={(assistantCount) => {
                    onUpdateExtraDebater(seat.participantId, {
                      assistantCount,
                      assistant: { ...seat.assistant, count: assistantCount },
                    });
                  }}
                  onChangeAssistantModel={(assistantModel) => {
                    onUpdateExtraDebater(seat.participantId, {
                      assistant: {
                        ...seat.assistant,
                        model: assistantModel,
                        effect: assistantModel.defaultEffect,
                      },
                    });
                  }}
                  onChangeAssistantEffect={(assistantEffect) => {
                    onUpdateExtraDebater(seat.participantId, {
                      assistant: { ...seat.assistant, effect: assistantEffect },
                    });
                  }}
                />
              );
            })}
          </div>
        </div>

        <div
          data-testid="discussion-budget-preview-bar"
          className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--card-border)]/70 pt-2.5 text-[11px] text-[var(--muted-foreground)]"
        >
          <label className="inline-flex flex-wrap items-center gap-1.5 font-medium text-[var(--foreground)]">
            <span>호출 예산 한도</span>
            <input
              type="number"
              aria-label="호출 예산 한도"
              data-testid="discussion-total-call-budget-input"
              min={budget.minSafeTotal}
              max={256}
              value={budget.effectiveTotal}
              onChange={(event) => {
                const parsed = Number.parseInt(event.target.value, 10);
                onChangeTotalCallBudget(Number.isFinite(parsed) ? parsed : null);
              }}
              className="w-16 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-0.5 text-center font-mono text-[11px] text-[var(--foreground)] tabular-nums"
            />
            <span className="font-mono text-[var(--muted-foreground)] tabular-nums">
              (권장 {String(budget.recommendedTotal)}회 · 일반 풀 {String(budget.generalPool)} + 마감 예약{' '}
              {String(budget.closingReserve)} 잠금)
            </span>
          </label>

          <span
            data-testid="discussion-reference-scope-badge"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--muted-foreground)]"
          >
            <FolderClosedIcon className="size-3 shrink-0" />
            <span>
              {hasWorkspace
                ? '연결 프로젝트 읽기 전용 참조'
                : '격리 빈 작업 디렉터리 (isolated cwd)'}
            </span>
          </span>
        </div>
      </section>
    </div>
  );
}
