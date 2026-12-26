import type { ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_BTN_SECONDARY } from '../../styles/twTokens';
import {
  ChevronRightIcon,
  FolderClosedIcon,
  RefreshIcon,
  ShieldIcon,
  WorkspaceToggleIcon,
} from '../icons/MonolineIcons';
import {
  DiscussionLiveSpeakerCard,
  type DiscussionPostConclusionMode,
  type DiscussionStepLiveTrace,
} from './DiscussionArenaLiveTraceCard';
import { DiscussionArenaTurnCard } from './DiscussionArenaTurnCard';
import { DiscussionLivePlanningInspector } from './DiscussionLivePlanningInspector';
import type { DiscussionTurnEditorialMeta } from './discussionArenaPresentation';
import type { DiscussionPlanningProgress } from './discussionPlanningHelpers';
import type {
  DiscussionAppliedPersonas,
  DiscussionSpec,
} from '../../api/types';
import type {
  DiscussionActiveStep,
  DiscussionTurn,
} from './runDiscussion';

export interface ArenaRoundGroupEntry {
  readonly roundIndex: number;
  readonly isPriorCollapsible: boolean;
  readonly label: string;
  readonly turns: readonly {
    readonly turn: DiscussionTurn;
    readonly meta: DiscussionTurnEditorialMeta;
  }[];
}

export function ArenaFocusedIssueBanner({
  indexLabel,
  title,
}: {
  readonly indexLabel: string;
  readonly title: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-testid="discussion-focused-issue-banner"
      className="space-y-1.5 rounded-2xl bg-[var(--sidebar)] px-5 py-4"
    >
      <div className="inline-flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
        <ShieldIcon className="size-3.5 shrink-0" />
        <span>{t('discussionArena.view.focusedIssue', { index: indexLabel })}</span>
      </div>
      <p className="text-base font-semibold text-[var(--foreground)]">{title}</p>
    </div>
  );
}

export function ArenaRoundGroupsList({
  roundGroups,
  expandedPriorRounds,
  focusedTurnSeq,
  running,
  onTogglePriorRound,
  onOpenFullTurn,
  onOpenForkModal,
}: {
  readonly roundGroups: readonly ArenaRoundGroupEntry[];
  readonly expandedPriorRounds: ReadonlySet<number>;
  readonly focusedTurnSeq: number | null;
  readonly running: boolean;
  readonly onTogglePriorRound: (roundIndex: number) => void;
  readonly onOpenFullTurn: (turnSeq: number) => void;
  readonly onOpenForkModal?: ((upToTurnSeq: number) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="space-y-1.5">
      {roundGroups.map((group) => {
        const isExpanded = !group.isPriorCollapsible || expandedPriorRounds.has(group.roundIndex);
        return (
          <section key={group.roundIndex} className="space-y-1">
            {group.isPriorCollapsible ? (
              <button
                type="button"
                data-testid={`discussion-prior-round-toggle-${String(group.roundIndex)}`}
                aria-expanded={isExpanded}
                onClick={() => {
                  onTogglePriorRound(group.roundIndex);
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-1 py-1 text-xs font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
              >
                <ChevronRightIcon
                  className={`size-3.5 shrink-0 transition-transform ${
                    isExpanded ? 'rotate-90' : ''
                  }`}
                />
                <span>{group.label}</span>
              </button>
            ) : null}

            {isExpanded ? (
              <ol
                aria-label={
                  group.isPriorCollapsible
                    ? t('discussionArena.view.roundTurnLog', { round: group.roundIndex })
                    : t('discussionArena.view.turnLog')
                }
                className="divide-y divide-[var(--card-border)]"
              >
                {group.turns.map(({ turn, meta }) => (
                  <DiscussionArenaTurnCard
                    key={`${turn.jobId}-${String(meta.turnSeq)}`}
                    turn={turn}
                    meta={meta}
                    isFocused={focusedTurnSeq === meta.turnSeq}
                    running={running}
                    onOpenFullTurn={onOpenFullTurn}
                    onOpenForkModal={onOpenForkModal}
                  />
                ))}
              </ol>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

export function ArenaLiveSpeakersList({
  activeSteps,
  hasRoundGroups,
  activeStepElapsedLabel,
  spec,
  appliedPersonas,
  resolveStepTrace,
}: {
  readonly activeSteps: readonly DiscussionActiveStep[];
  readonly hasRoundGroups: boolean;
  readonly activeStepElapsedLabel: string;
  readonly spec: DiscussionSpec | null | undefined;
  readonly appliedPersonas?: DiscussionAppliedPersonas | undefined;
  readonly resolveStepTrace: (stepIndex: number) => DiscussionStepLiveTrace;
}): ReactElement {
  const { t } = useTranslation();
  const isParallel = activeSteps.length > 1;
  return (
    <ol
      aria-label={t(hasRoundGroups ? 'discussionArena.view.liveTurns' : 'discussionArena.view.turnLog')}
      data-testid={isParallel ? 'discussion-blind-parallel-active-row' : undefined}
      className="divide-y divide-[var(--card-border)] border-t border-[var(--card-border)]"
    >
      {activeSteps.map((step) => (
        <DiscussionLiveSpeakerCard
          key={`active-${String(step.round)}-${String(step.stepIndex)}-${step.role}`}
          step={step}
          trace={resolveStepTrace(step.stepIndex)}
          activeStepElapsedLabel={activeStepElapsedLabel}
          spec={spec}
          appliedPersonas={appliedPersonas}
          isParallel={isParallel}
        />
      ))}
    </ol>
  );
}

export function ArenaPostConclusionPane({
  effectivePostMode,
  handoffSection,
  planningBusy,
  defaultPlanningProgress,
  planningProgress,
  handoffError,
  memorySection,
  scheduleSection,
  onCancelPlanHandoff,
  onRequestPlanHandoff,
}: {
  readonly effectivePostMode: DiscussionPostConclusionMode | null;
  readonly handoffSection: ReactNode;
  readonly planningBusy: boolean;
  readonly defaultPlanningProgress: DiscussionPlanningProgress;
  readonly planningProgress: DiscussionPlanningProgress | null;
  readonly handoffError: string | null;
  readonly memorySection: ReactNode;
  readonly scheduleSection: ReactNode;
  readonly onCancelPlanHandoff?: (() => void) | undefined;
  readonly onRequestPlanHandoff?: (() => void) | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (effectivePostMode === 'planning') {
    const planningPanelContent =
      handoffSection !== undefined ? (
        handoffSection
      ) : planningBusy ? (
        <DiscussionLivePlanningInspector
          progress={planningProgress ?? defaultPlanningProgress}
          onCancel={() => {
            onCancelPlanHandoff?.();
          }}
        />
      ) : null;
    if (planningPanelContent === null && handoffError === null) {
      return null;
    }
    return (
      <div data-testid="discussion-post-conclusion-planning-pane">
        {planningPanelContent ?? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-3.5 py-2.5 text-xs text-[var(--error)]"
          >
            <span>{handoffError}</span>
            {onRequestPlanHandoff !== undefined ? (
              <button type="button" onClick={onRequestPlanHandoff} className={TW_BTN_SECONDARY}>
                <RefreshIcon className="size-3.5" />
                <span>{t('discussionArena.view.retry')}</span>
              </button>
            ) : null}
          </div>
        )}
      </div>
    );
  }
  if (effectivePostMode === 'memory' && memorySection !== undefined) {
    return <div data-testid="discussion-post-conclusion-memory-pane">{memorySection}</div>;
  }
  if (effectivePostMode === 'schedule' && scheduleSection !== undefined) {
    return <div data-testid="discussion-post-conclusion-schedule-pane">{scheduleSection}</div>;
  }
  return null;
}

export function ArenaSourcesSidebarHint({
  totalSourceCount,
  onOpenSourcesTab,
}: {
  readonly totalSourceCount: number;
  readonly onOpenSourcesTab: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-testid="discussion-sources-sidebar-hint"
      className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--card-border)] pt-3 text-xs text-[var(--muted-foreground)]"
    >
      <div className="flex items-center gap-2">
        <FolderClosedIcon className="size-3.5 shrink-0" />
        <span>
          {t('discussionArena.view.sourcesHintBefore')}{' '}
          <strong className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
            {String(totalSourceCount)}
          </strong>
          {t('discussionArena.view.sourcesHintAfter')}
        </span>
      </div>
      <button
        type="button"
        data-testid="discussion-open-sources-sidebar-button"
        onClick={onOpenSourcesTab}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--card-border)] bg-[var(--sidebar)] px-2.5 py-1 text-[11px] font-medium text-[var(--foreground)] hover:bg-[var(--secondary)]"
      >
        <WorkspaceToggleIcon className="size-3 shrink-0 text-[var(--muted-foreground)]" />
        <span>{t('discussionArena.view.openSources')}</span>
      </button>
    </div>
  );
}
