import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import {
  buildPipelineStages,
  formatClockMmSs,
  hasNonEmptyText,
  resolveUnwrappedDraftPreview,
  type DiscussionPlanningProgress,
  type DiscussionPlanningTrace,
} from './discussionPlanningHelpers';
import {
  PlanningActionKindIcon,
  PlanningEventLogPanel,
  PlanningHeaderRow,
  PlanningReasoningPanel,
  PlanningStageRail,
} from './DiscussionLivePlanningPanels';

export type { DiscussionPlanningProgress, DiscussionPlanningTrace };
export { PlanningActionKindIcon };

export interface DiscussionLivePlanningInspectorProps {
  readonly progress: DiscussionPlanningProgress;
  readonly onCancel: () => void;
  readonly embedded?: boolean | undefined;
}

export function DiscussionLivePlanningInspector({
  progress,
  onCancel,
  embedded = false,
}: DiscussionLivePlanningInspectorProps): ReactElement {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion() === true;
  const [mountNowMs] = useState<number>(() => Date.now());
  const [tickNowMs, setTickNowMs] = useState<number>(() => Date.now());
  const [citedPathsOpen, setCitedPathsOpen] = useState<boolean>(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTickNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, []);

  const originMs =
    progress.clientStartedAtMs ??
    (Math.abs(mountNowMs - progress.startedAtMs) < 3_600_000 ? progress.startedAtMs : mountNowMs);
  const elapsedMs = Math.max(0, progress.elapsedMs, tickNowMs - originMs);
  const elapsedClockLabel = formatClockMmSs(elapsedMs);
  const stages = useMemo(() => buildPipelineStages(progress), [progress]);
  const trimmedReasoning =
    hasNonEmptyText(progress.latestReasoning) && progress.latestReasoning !== null
      ? progress.latestReasoning.trim()
      : null;
  const unwrappedDraftPreview = useMemo(
    () => resolveUnwrappedDraftPreview(progress.latestDraftPreview),
    [progress.latestDraftPreview],
  );

  const workbenchContent = (
    <div className="space-y-4 bg-transparent">
      <PlanningHeaderRow
        progress={progress}
        elapsedClockLabel={elapsedClockLabel}
        reduceMotion={reduceMotion}
        onCancel={onCancel}
      />
      <PlanningStageRail stages={stages} />
      <div className="grid grid-cols-1 gap-6 @2xl:grid-cols-12 @2xl:divide-x @2xl:divide-[var(--border)]/50">
        <PlanningReasoningPanel
          latestActionLabel={progress.latestActionLabel}
          latestDetail={progress.latestDetail}
          trimmedReasoning={trimmedReasoning}
          unwrappedDraftPreview={unwrappedDraftPreview}
          reduceMotion={reduceMotion}
        />
        <PlanningEventLogPanel
          liveEvents={progress.liveEvents}
          citedPaths={progress.citedPaths}
          citedPathsOpen={citedPathsOpen}
          onToggleCitedPaths={() => {
            setCitedPathsOpen((prev) => !prev);
          }}
        />
      </div>
    </div>
  );

  if (embedded) {
    return (
      <div
        data-testid="discussion-live-planning-inspector"
        className="w-full border-t border-[var(--border)]/60 pt-4"
      >
        {workbenchContent}
      </div>
    );
  }

  return (
    <section
      aria-label={t('discussionArena.planning.sectionAria')}
      data-testid="discussion-live-planning-inspector"
      className="w-full border-t border-[var(--border)]/60 pt-5"
    >
      <div className="mx-auto w-full px-1 @xl:w-[92%]">{workbenchContent}</div>
    </section>
  );
}
