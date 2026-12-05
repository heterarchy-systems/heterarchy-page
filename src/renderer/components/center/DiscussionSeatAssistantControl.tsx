import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ModelAvailability } from '../../config/modelAvailability';
import {
  formatNativeEffectTitle,
  useModelCatalog,
  type BenchmarkModelSpec,
} from '../../config/modelCatalog';
import { ProfilesIcon } from '../icons/MonolineIcons';
import {
  DISCUSSION_ASSISTANT_COUNTS,
  formatSeatAssistantBadge,
  parseBackstageAssistantLabel,
  type DiscussionAssistantCount,
  type DiscussionAssistantsMap,
  type DiscussionDebaterRole,
  type DiscussionSeatAssistantConfig,
} from './discussionAssistantConfig';
import type { DiscussionParticipantRole, DiscussionReasoningEntry } from './runDiscussion';

export interface DiscussionSeatAssistantControlProps {
  readonly role: DiscussionParticipantRole;
  readonly seatLabel: string;
  readonly assistants?: DiscussionAssistantsMap | undefined;
  readonly running: boolean;
  readonly concluded: boolean;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly onChangeCount?:
    | ((role: DiscussionDebaterRole, count: DiscussionAssistantCount) => void)
    | undefined;
  readonly onChangeModel?:
    | ((role: DiscussionDebaterRole, model: BenchmarkModelSpec) => void)
    | undefined;
  readonly onChangeEffect?:
    | ((role: DiscussionDebaterRole, effect: string) => void)
    | undefined;
}

function AssistantModelEffectSection({
  role,
  seatLabel,
  config,
  running,
  availabilityMap,
  onChangeModel,
  onChangeEffect,
}: {
  readonly role: DiscussionDebaterRole;
  readonly seatLabel: string;
  readonly config: DiscussionSeatAssistantConfig;
  readonly running: boolean;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly onChangeModel?:
    | ((role: DiscussionDebaterRole, model: BenchmarkModelSpec) => void)
    | undefined;
  readonly onChangeEffect?:
    | ((role: DiscussionDebaterRole, effect: string) => void)
    | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const modelCatalog = useModelCatalog();
  return (
    <div
      data-testid={`discussion-seat-assistant-panel-${role}`}
      className="space-y-2 rounded-xl border border-[var(--debate-border)]/85 bg-[var(--card)]/75 p-2"
    >
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[var(--debate-ink)]">
            {t('discussionArena.assistant.modelHeading')}
          </span>
          <span className="font-mono text-[11px] text-[var(--debate-muted)]">
            {config.model.provider === 'codex' ? 'Codex' : 'AGY'}
          </span>
        </div>

        <div
          role="group"
          aria-label={t('discussionArena.assistant.modelGroupAria', { seat: seatLabel })}
          data-testid={`discussion-seat-assistant-model-list-${role}`}
          className="grid grid-cols-2 gap-1"
        >
          {modelCatalog.discussionAssistantModels.map((candidate) => {
            const isSelected = config.model.id === candidate.id;
            const avail = availabilityMap?.get(candidate.id);
            const unusable = avail !== undefined && !avail.usable;
            return (
              <button
                key={candidate.id}
                type="button"
                disabled={running}
                aria-pressed={isSelected}
                data-testid={`discussion-seat-assistant-model-${role}-${candidate.id}`}
                onClick={() => {
                  onChangeModel?.(role, candidate);
                }}
                className={`flex min-w-0 items-center justify-between gap-1 px-2 py-1 rounded-lg border text-left text-[11px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--link)] disabled:opacity-55 ${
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
          {t('discussionArena.assistant.effectHeading')}
        </span>
        <div
          role="group"
          aria-label={t('discussionArena.assistant.effectGroupAria', { seat: seatLabel })}
          data-testid={`discussion-seat-assistant-effect-${role}`}
          className="flex flex-wrap items-center gap-1 p-1 rounded-xl border border-[var(--debate-border)] bg-[var(--card)]/90"
        >
          {config.model.effects.map((eff) => {
            const isSelected = config.effect === eff;
            return (
              <button
                key={eff}
                type="button"
                disabled={running}
                aria-pressed={isSelected}
                onClick={() => {
                  onChangeEffect?.(role, eff);
                }}
                className={`flex-1 min-w-0 px-1.5 py-0.5 rounded-lg font-mono text-[11px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--link)] disabled:opacity-55 ${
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
  );
}

/**
 * Per-seat backstage assistant control inside `SeatNodeCard`:
 * - `moderator`: quiet structural solo lock (`단독 중재 고정 · 조수 없음`).
 * - `a` / `b`: compact `탐색 조수 (발언권 없음)` 0..3 selector + 4-model cross-provider picker.
 */
export function DiscussionSeatAssistantControl({
  role,
  seatLabel,
  assistants,
  running,
  concluded,
  availabilityMap,
  onChangeCount,
  onChangeModel,
  onChangeEffect,
}: DiscussionSeatAssistantControlProps): ReactElement {
  const { t } = useTranslation();
  if (role === 'moderator') {
    return (
      <div
        data-testid="discussion-seat-assistants-locked-moderator"
        className="flex items-center gap-1.5 rounded-xl border border-[var(--debate-border)]/75 bg-[var(--card)]/55 px-2.5 py-1.5 text-[11px] font-medium text-[var(--debate-muted)]"
      >
        <ProfilesIcon className="size-3.5 shrink-0 text-[var(--debate-muted)]" />
        <span>{t('discussionArena.assistant.moderatorLocked')}</span>
      </div>
    );
  }

  const config = assistants?.[role];
  const count = config?.count ?? 0;
  const badgeText = formatSeatAssistantBadge(config, t);

  return (
    <div className="space-y-1.5 border-t border-[var(--debate-border)]/65 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-[11px] font-semibold text-[var(--debate-ink)]">
          {t('discussionArena.assistant.scoutHeading')}
        </span>
        {badgeText !== null && (running || concluded) ? (
          <span
            data-testid={`discussion-seat-assistant-badge-${role}`}
            className="inline-flex items-center px-2 py-0.5 rounded-full border border-[var(--debate-lavender-border)] bg-[var(--debate-lavender-bg)] text-[11px] font-semibold text-[var(--debate-lavender-ink)]"
          >
            {badgeText}
          </span>
        ) : null}
      </div>

      <div
        role="group"
        aria-label={t('discussionArena.assistant.countGroupAria', { seat: seatLabel })}
        data-testid={`discussion-seat-assistant-count-${role}`}
        className="flex items-center gap-1 rounded-xl border border-[var(--debate-border)] bg-[var(--card)]/85 p-1"
      >
        {DISCUSSION_ASSISTANT_COUNTS.map((option) => {
          const isSelected = count === option;
          return (
            <button
              key={option}
              type="button"
              disabled={running}
              aria-pressed={isSelected}
              data-count={String(option)}
              onClick={() => {
                onChangeCount?.(role, option);
              }}
              className={`min-w-0 flex-1 whitespace-nowrap rounded-lg px-1.5 py-1 text-center text-[11px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--link)] disabled:opacity-55 ${
                isSelected
                  ? 'bg-[var(--debate-ink)] font-semibold text-[var(--card)]'
                  : 'font-medium text-[var(--debate-muted)] hover:bg-[var(--secondary)] hover:text-[var(--debate-ink)]'
              }`}
            >
              {option === 0
                ? t('discussionArena.assistant.countNone')
                : t('discussionArena.assistant.countN', { count: option })}
            </button>
          );
        })}
      </div>

      {config !== undefined && count > 0 ? (
        <AssistantModelEffectSection
          role={role}
          seatLabel={seatLabel}
          config={config}
          running={running}
          availabilityMap={availabilityMap}
          onChangeModel={onChangeModel}
          onChangeEffect={onChangeEffect}
        />
      ) : null}
    </div>
  );
}

/**
 * Compact backstage assistant badge shown under Participant A/B wings in `DiscussionArenaView`.
 */
export function DiscussionArenaAssistantBadge({
  role,
  assistants,
}: {
  readonly role: DiscussionDebaterRole;
  readonly assistants?: DiscussionAssistantsMap | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  const badge = formatSeatAssistantBadge(assistants?.[role], t);
  if (badge === null) {
    return null;
  }
  return (
    <div
      data-testid={`discussion-arena-assistant-badge-${role}`}
      className="flex max-w-full items-center gap-1 truncate text-[11px] text-[var(--debate-lavender-accent)]"
    >
      <span className="truncate">{badge}</span>
    </div>
  );
}

/**
 * Renders an individual live/completed activity trace entry, styling `[조수 #k ...]` backstage
 * research events with a dedicated quiet scouting pill inside the parent debater's trace.
 */
export function DiscussionActivityTraceItem({
  activity,
  icon,
}: {
  readonly activity: DiscussionReasoningEntry;
  readonly icon: ReactElement;
}): ReactElement {
  const backstage = parseBackstageAssistantLabel(activity.label);
  return (
    <li
      data-testid={backstage !== null ? 'discussion-backstage-assistant-activity' : undefined}
      className="flex min-w-0 items-center gap-2 text-xs text-[var(--muted-foreground)]"
    >
      {icon}
      {backstage !== null ? (
        <>
          <span className="shrink-0 rounded-lg bg-[var(--debate-lavender-bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--debate-lavender-accent)]">
            {backstage.prefix}
          </span>
          {backstage.rest.length > 0 ? (
            <span className="shrink-0 text-[var(--foreground)]">{backstage.rest}</span>
          ) : null}
        </>
      ) : (
        <span className="shrink-0 text-[var(--foreground)]">{activity.label}</span>
      )}
      {activity.detail !== null ? (
        <span className="min-w-0 truncate text-[var(--muted-foreground)]">
          {activity.detail}
        </span>
      ) : null}
    </li>
  );
}
