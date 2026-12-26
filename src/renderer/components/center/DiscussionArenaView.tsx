import { useRef, type ReactElement } from 'react';
import { DiscussionArenaFeedColumn } from './DiscussionArenaFeedColumn';
import { DiscussionArenaHeader } from './DiscussionArenaHeader';
import { DiscussionArenaInterventionBox } from './DiscussionArenaInterventionBox';
import { DiscussionArenaLiveSidebar } from './DiscussionArenaLiveSidebar';
import type {
  DiscussionPostConclusionMode,
  DiscussionStepLiveTrace,
} from './DiscussionArenaLiveTraceCard';
import { DiscussionMockupCompareModal } from './DiscussionMockupCompareModal';
import type { DiscussionArenaViewProps } from './discussionArenaTypes';
import { useArenaScrollEffect, useDiscussionArenaViewModel } from './useDiscussionArenaViewModel';

export type { DiscussionArenaViewProps, DiscussionPostConclusionMode, DiscussionStepLiveTrace };

/** Neutral editorial 2-column live deliberation workbench with inline Full-Turn Reader and integrated right panel. */
export function DiscussionArenaView(props: DiscussionArenaViewProps): ReactElement {
  const feedScrollRef = useRef<HTMLDivElement | null>(null);
  const endOfFeedRef = useRef<HTMLDivElement | null>(null);
  const recoverySectionRef = useRef<HTMLElement | null>(null);
  const interventionTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const vm = useDiscussionArenaViewModel(props);

  useArenaScrollEffect({
    scrollTargetRequest: props.scrollTargetRequest ?? null,
    turnCount: props.turns.length,
    reduceMotion: vm.reduceMotion,
    feedScrollRef,
  });

  const handleOpenFullTurn = (turnSeq: number): void => {
    vm.setReadingTurnSeq(turnSeq);
    if (feedScrollRef.current !== null) {
      feedScrollRef.current.scrollTop = 0;
    }
  };

  const handleResumeClick = (): void => {
    if (vm.needsModelSwap && vm.sessionId !== null) {
      vm.setManualRecoverySessionId(vm.sessionId);
      const behavior = vm.reduceMotion ? 'auto' : 'smooth';
      if (recoverySectionRef.current !== null) {
        recoverySectionRef.current.scrollIntoView({ behavior, block: 'center' });
      } else {
        window.requestAnimationFrame(() => {
          recoverySectionRef.current?.scrollIntoView({ behavior, block: 'center' });
        });
      }
      return;
    }
    void props.onResumeDiscussion?.(props.models, props.effects);
  };

  const handleSteerStopped = (): void => {
    interventionTextareaRef.current?.focus();
  };

  return (
    <div
      data-testid="discussion-arena-view"
      className="relative flex min-h-0 flex-1 flex-col overflow-clip bg-[var(--background)]"
    >
      <DiscussionArenaHeader {...vm.headerProps} onResumeDiscussion={handleResumeClick} />

      <div className="flex min-h-0 flex-1 overflow-clip">
        <DiscussionArenaFeedColumn
          feedScrollRef={feedScrollRef}
          endOfFeedRef={endOfFeedRef}
          recoverySectionRef={recoverySectionRef}
          data={{
            ...vm.feedData,
            onOpenFullTurn: handleOpenFullTurn,
            onSteerStopped: handleSteerStopped,
          }}
        />

        <div
          className={`${vm.sidebarOpenOnNarrow ? 'flex' : 'hidden lg:flex'} min-h-0 shrink-0 flex-col`}
        >
          <DiscussionArenaLiveSidebar {...vm.sidebarProps} onOpenFullTurn={handleOpenFullTurn} />
        </div>
      </div>

      {vm.showInterventionBox ? (
        <DiscussionArenaInterventionBox
          running={props.running}
          canRun={props.canRun}
          queuedInterventionCount={props.queuedInterventionCount}
          textareaRef={interventionTextareaRef}
          onUploadMedia={props.onUploadMedia}
          onSubmitIntervention={props.onSubmitIntervention}
        />
      ) : null}

      {vm.showMockupCompare ? (
        <DiscussionMockupCompareModal
          entries={vm.arenaMockups}
          onClose={vm.closeMockupCompare}
        />
      ) : null}
    </div>
  );
}
