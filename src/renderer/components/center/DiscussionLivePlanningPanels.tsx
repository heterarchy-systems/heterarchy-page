import type { ReactElement } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import type { ConsoleChatActionKind } from '../../api/types';
import { formatNativeEffectTitle } from '../../config/modelCatalog';
import { MarkdownContent } from '../common/MarkdownContent';
import {
  AutoSparkIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  DiscussionIcon,
  EditPencilIcon,
  FolderClosedIcon,
  PlanCheckIcon,
  ScheduledIcon,
  SearchIcon,
  SkillsLayersIcon,
  TerminalIcon,
} from '../icons/MonolineIcons';
import {
  formatEventStatusLabel,
  hasNonEmptyText,
  resolveActiveActionPillKey,
  resolveModelLabel,
  type DiscussionPlanningProgress,
  type PipelineStageSpec,
  type PipelineStageState,
} from './discussionPlanningHelpers';

export function PlanningActionKindIcon({
  actionKind,
}: {
  readonly actionKind: ConsoleChatActionKind;
}): ReactElement {
  switch (actionKind) {
    case 'search':
      return <SearchIcon className="size-3.5 shrink-0 text-[var(--debate-butter-accent)]" />;
    case 'files':
      return <FolderClosedIcon className="size-3.5 shrink-0 text-[var(--debate-sage-accent)]" />;
    case 'thinking':
      return <AutoSparkIcon className="size-3.5 shrink-0 text-[var(--debate-lavender-accent)]" />;
    case 'writing':
      return <EditPencilIcon className="size-3.5 shrink-0 text-[var(--link)]" />;
    case 'tool':
      return <SkillsLayersIcon className="size-3.5 shrink-0 text-[var(--debate-muted)]" />;
    case 'lifecycle':
      return <TerminalIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />;
  }
}

function StageBadgeIcon({
  stageId,
  state,
}: {
  readonly stageId: number;
  readonly state: PipelineStageState;
}): ReactElement {
  if (state === 'done') {
    return <CheckIcon className="size-3.5 shrink-0 text-[var(--debate-sage-accent)]" />;
  }
  const iconClass =
    state === 'active'
      ? 'size-3.5 shrink-0 text-[var(--debate-butter-accent)]'
      : 'size-3.5 shrink-0 text-[var(--muted-foreground)]';
  switch (stageId) {
    case 1:
      return <DiscussionIcon className={iconClass} />;
    case 2:
      return <SearchIcon className={iconClass} />;
    case 3:
      return <AutoSparkIcon className={iconClass} />;
    default:
      return <EditPencilIcon className={iconClass} />;
  }
}

const STAGE_TEXT_CLASSES: Record<PipelineStageState, string> = {
  active: 'font-semibold text-[var(--foreground)]',
  done: 'font-medium text-[var(--debate-sage-accent)]',
  pending: 'font-normal text-[var(--muted-foreground)]',
};

export function PlanningHeaderRow({
  progress,
  elapsedClockLabel,
  reduceMotion,
  onCancel,
}: {
  readonly progress: DiscussionPlanningProgress;
  readonly elapsedClockLabel: string;
  readonly reduceMotion: boolean;
  readonly onCancel: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const modelLabel = resolveModelLabel(progress.moderatorModelId, progress.moderatorModelName);
  const effectLabel = formatNativeEffectTitle(progress.effect);
  const activeActionPillLabel = t(resolveActiveActionPillKey(progress));

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
        <span className="relative inline-flex size-2.5 shrink-0 items-center justify-center">
          {!reduceMotion ? (
            <motion.span
              aria-hidden="true"
              animate={{ scale: [1, 1.85, 1], opacity: [0.55, 0, 0.55] }}
              transition={{ duration: 1.8, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
              className="absolute inset-0 rounded-full bg-[var(--debate-butter-accent)]"
            />
          ) : null}
          <span className="relative size-2 rounded-full bg-[var(--debate-butter-accent)]" />
        </span>

        <span className="inline-flex items-center gap-1.5 text-sm font-semibold tracking-tight text-[var(--foreground)]">
          <PlanCheckIcon className="size-4 shrink-0 text-[var(--foreground)]" />
          <span>{t('discussionArena.planning.heading')}</span>
        </span>

        <span className="font-mono text-[11px] font-medium text-[var(--muted-foreground)]">
          {modelLabel} · {effectLabel}
        </span>

        <span
          data-testid="planning-active-action-pill"
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--link)]"
        >
          <AutoSparkIcon className="size-3 shrink-0" />
          <span>{activeActionPillLabel}</span>
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
          {t('discussionArena.planning.stats', {
            turns: progress.turnCount,
            paths: progress.citedPaths.length,
          })}
          {progress.promptChars > 0
            ? t('discussionArena.planning.statsChars', {
                chars: progress.promptChars.toLocaleString(),
              })
            : ''}
        </span>

        <span
          data-testid="planning-elapsed-timer"
          className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[var(--foreground)] tabular-nums"
        >
          <ScheduledIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
          <span>{elapsedClockLabel}</span>
        </span>

        <button
          type="button"
          data-testid="discussion-cancel-planning-btn"
          aria-label={t('discussionArena.planning.cancelAria')}
          onClick={onCancel}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
        >
          <CloseIcon className="size-3.5 shrink-0" />
          <span>{t('discussionArena.planning.cancel')}</span>
        </button>
      </div>
    </div>
  );
}

export function PlanningStageRail({
  stages,
}: {
  readonly stages: readonly PipelineStageSpec[];
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      role="list"
      aria-label={t('discussionArena.planning.stagesAria')}
      className="flex flex-wrap items-center gap-y-2 border-y border-[var(--border)]/60 py-2.5"
    >
      {stages.map((stage, idx) => (
        <div
          key={stage.id}
          className={`flex min-w-0 items-center ${idx < stages.length - 1 ? 'flex-1' : ''}`}
        >
          <div
            role="listitem"
            data-testid={`planning-stage-${String(stage.id)}`}
            data-state={stage.state}
            className={`flex shrink-0 items-center gap-1.5 text-xs transition-colors duration-200 ${STAGE_TEXT_CLASSES[stage.state]}`}
          >
            <StageBadgeIcon stageId={stage.id} state={stage.state} />
            <span className="font-mono text-[11px] tabular-nums">{String(stage.id)}</span>
            <span>{t(stage.labelKey)}</span>
          </div>
          {idx < stages.length - 1 ? (
            <span
              aria-hidden="true"
              className={`mx-2.5 hidden h-px min-w-3 flex-1 @lg:block ${
                stage.state === 'done' ? 'bg-[var(--debate-sage-accent)]/45' : 'bg-[var(--border)]/60'
              }`}
            />
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function PlanningReasoningPanel({
  latestActionLabel,
  latestDetail,
  trimmedReasoning,
  unwrappedDraftPreview,
  reduceMotion,
}: {
  readonly latestActionLabel: string | null;
  readonly latestDetail: string | null;
  readonly trimmedReasoning: string | null;
  readonly unwrappedDraftPreview: string | null;
  readonly reduceMotion: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex min-w-0 flex-col gap-5 @2xl:col-span-7 @2xl:pr-2">
      <div data-testid="planning-live-reasoning" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <AutoSparkIcon className="size-3.5 shrink-0 text-[var(--debate-lavender-accent)]" />
            <h4 className="text-xs font-semibold text-[var(--foreground)]">
              {t('discussionArena.planning.reasoningHeading')}
            </h4>
          </div>
          {latestActionLabel !== null ? (
            <span className="truncate font-mono text-[11px] text-[var(--muted-foreground)]">
              {latestActionLabel}
              {latestDetail !== null ? ` · ${latestDetail}` : ''}
            </span>
          ) : null}
        </div>

        {trimmedReasoning !== null ? (
          <div className="codex-scroll max-h-56 overflow-y-auto pr-1">
            <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-[var(--foreground)]">
              {trimmedReasoning}
            </p>
          </div>
        ) : (
          <div className="flex items-start gap-2 py-1 text-xs text-[var(--muted-foreground)]">
            <motion.span
              aria-hidden="true"
              animate={reduceMotion ? { opacity: 1 } : { opacity: [0.45, 1, 0.45] }}
              transition={
                reduceMotion
                  ? { duration: 0 }
                  : { duration: 1.8, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }
              }
              className="mt-0.5 shrink-0 text-[var(--debate-lavender-accent)]"
            >
              <AutoSparkIcon className="size-3.5" />
            </motion.span>
            <p className="leading-relaxed">{t('discussionArena.planning.reasoningPlaceholder')}</p>
          </div>
        )}
      </div>

      {unwrappedDraftPreview !== null ? (
        <div
          data-testid="planning-live-draft-preview"
          className="space-y-2 border-t border-[var(--border)]/50 pt-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <EditPencilIcon className="size-3.5 shrink-0 text-[var(--link)]" />
              <h4 className="text-xs font-semibold text-[var(--foreground)]">
                {t('discussionArena.planning.draftHeading')}
              </h4>
            </div>
            <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
              {t('discussionArena.planning.draftChars', { chars: unwrappedDraftPreview.length })}
            </span>
          </div>

          <div className="codex-scroll max-h-56 overflow-y-auto pr-1">
            <MarkdownContent text={unwrappedDraftPreview} className="text-xs" />
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function PlanningEventLogPanel({
  liveEvents,
  citedPaths,
  citedPathsOpen,
  onToggleCitedPaths,
}: {
  readonly liveEvents: DiscussionPlanningProgress['liveEvents'];
  readonly citedPaths: readonly string[];
  readonly citedPathsOpen: boolean;
  readonly onToggleCitedPaths: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-testid="planning-live-event-log"
      className="flex min-w-0 flex-col gap-3.5 @2xl:col-span-5 @2xl:pl-6"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <TerminalIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
          <h4 className="text-xs font-semibold text-[var(--foreground)]">
            {t('discussionArena.planning.eventLogHeading')}
          </h4>
        </div>
        <span className="text-[11px] text-[var(--muted-foreground)] tabular-nums">
          {t('discussionArena.planning.itemCount', { count: liveEvents.length })}
        </span>
      </div>

      {liveEvents.length > 0 ? (
        <ul
          aria-label={t('discussionArena.planning.eventLogAria')}
          className="codex-scroll max-h-64 space-y-2.5 overflow-y-auto pr-1"
        >
          {liveEvents.map((ev, idx) => {
            const statusLabel = formatEventStatusLabel(ev.status, t);
            return (
              <li
                key={`${String(ev.sequence)}-${ev.eventType}-${String(idx)}`}
                className="flex items-start gap-2 border-b border-[var(--border)]/40 pb-2 text-xs last:border-b-0 last:pb-0"
              >
                <span className="mt-0.5 shrink-0">
                  <PlanningActionKindIcon actionKind={ev.actionKind} />
                </span>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-medium text-[var(--foreground)]">{ev.actionLabel}</span>
                    {statusLabel !== null ? (
                      <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                        {statusLabel}
                      </span>
                    ) : null}
                  </div>
                  {hasNonEmptyText(ev.detail) ? (
                    <p className="break-all font-mono text-[11px] text-[var(--muted-foreground)]">
                      {ev.detail}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
          {t('discussionArena.planning.eventLogEmpty')}
        </p>
      )}

      {citedPaths.length > 0 ? (
        <div className="space-y-2 border-t border-[var(--border)]/50 pt-3">
          <button
            type="button"
            data-testid="planning-cited-paths-toggle"
            aria-expanded={citedPathsOpen}
            onClick={onToggleCitedPaths}
            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg py-0.5 text-left text-[11px] font-semibold text-[var(--muted-foreground)] transition-colors duration-150 hover:text-[var(--foreground)]"
          >
            <span className="inline-flex items-center gap-1.5">
              <FolderClosedIcon className="size-3.5 shrink-0 text-[var(--debate-sage-accent)]" />
              <span>{t('discussionArena.planning.citedPaths')}</span>
              <span className="rounded-full bg-[var(--secondary)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--foreground)] tabular-nums">
                {t('discussionArena.planning.itemCount', { count: citedPaths.length })}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 text-[11px]">
              <span>
                {t(
                  citedPathsOpen
                    ? 'discussionArena.planning.collapse'
                    : 'discussionArena.planning.expand',
                )}
              </span>
              <ChevronDownIcon
                className={`size-3 shrink-0 transition-transform duration-150 ${
                  citedPathsOpen ? 'rotate-180' : ''
                }`}
              />
            </span>
          </button>

          {citedPathsOpen ? (
            <div
              data-testid="planning-cited-paths-list"
              className="codex-scroll flex max-h-44 flex-wrap items-center gap-1.5 overflow-y-auto pr-1"
            >
              {citedPaths.map((citedPath) => (
                <span
                  key={citedPath}
                  className="inline-flex max-w-full items-center gap-1 rounded-lg bg-[var(--secondary)]/70 px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
                >
                  <FolderClosedIcon className="size-3 shrink-0 text-[var(--debate-sage-accent)]" />
                  <span className="truncate">{citedPath}</span>
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
