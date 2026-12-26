import { useEffect, useState, type RefObject } from 'react';
import { useReducedMotion } from 'motion/react';
import type { DiscussionLiveSidebarTab } from './DiscussionArenaLiveSidebar';
import type { DiscussionPostConclusionMode } from './DiscussionArenaLiveTraceCard';
import {
  buildArenaFeedData,
  buildArenaHeaderProps,
  buildArenaSidebarProps,
  type ArenaPostConclusionSlice,
} from './discussionArenaPropBuilders';
import {
  downloadDiscussionMarkdown,
  isEditableEventTarget,
  mapExternalRightTab,
  resolveArenaPostConclusionMode,
} from './discussionArenaViewHelpers';
import {
  buildDiscussionMarkdownExport,
  sanitizeDiscussionExportFilename,
} from './discussionSources';
import { useDiscussionArenaDerivedData } from './useDiscussionArenaDerivedData';
import type { DiscussionArenaViewProps } from './discussionArenaTypes';

const NOOP = (): void => undefined;

export function useArenaScrollEffect(params: {
  readonly scrollTargetRequest: { readonly turnSeq: number; readonly nonce: number } | null;
  readonly turnCount: number;
  readonly reduceMotion: boolean;
  readonly feedScrollRef: RefObject<HTMLDivElement | null>;
}): void {
  const { scrollTargetRequest, turnCount, reduceMotion, feedScrollRef } = params;
  useEffect(() => {
    if (scrollTargetRequest === null) return;
    const container = feedScrollRef.current;
    if (container === null) return;
    const target = container.querySelector(
      `[data-turn-seq="${String(scrollTargetRequest.turnSeq)}"]`,
    );
    if (target !== null && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
    }
  }, [scrollTargetRequest, turnCount, reduceMotion, feedScrollRef]);
}

function useArenaEscapeListener(readingTurnSeq: number | null, onClearReading: () => void): void {
  useEffect(() => {
    if (readingTurnSeq === null) return undefined;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !isEditableEventTarget(event.target)) {
        event.preventDefault();
        onClearReading();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [readingTurnSeq, onClearReading]);
}

function useArenaPostConclusionState(props: DiscussionArenaViewProps): ArenaPostConclusionSlice {
  const [internalPostMode, setInternalPostMode] = useState<DiscussionPostConclusionMode | null>(
    null,
  );
  const planningBusy = props.planningBusy ?? false;
  const adrDraftBusy = props.adrDraftBusy ?? false;
  const adrCommitBusy = props.adrCommitBusy ?? false;
  const adrReceipt = props.adrReceipt ?? null;
  const hasPlanContent =
    (props.hasPlanDraft ?? false) || props.handoffSection !== undefined || planningBusy;
  const hasMemoryContent =
    (props.hasAdrDraft ?? false) || adrDraftBusy || adrCommitBusy || adrReceipt !== null;
  const hasScheduleContent = props.hasScheduleContent ?? false;

  const effectivePostMode = resolveArenaPostConclusionMode({
    controlledMode: props.postConclusionMode,
    internalMode: internalPostMode,
    planningBusy,
    hasHandoffSection: props.handoffSection !== undefined,
    adrBusy: adrDraftBusy || adrCommitBusy,
  });

  const selectPostMode = (mode: DiscussionPostConclusionMode): void => {
    if (props.onSelectPostConclusionMode !== undefined) {
      props.onSelectPostConclusionMode(mode);
    } else {
      setInternalPostMode(mode);
    }
  };

  return {
    hasPlanContent,
    hasMemoryContent,
    hasScheduleContent,
    canShowPlanningSegment: props.onRequestPlanHandoff !== undefined || hasPlanContent,
    canShowMemorySegment: props.onRequestAdrDraft !== undefined || hasMemoryContent,
    canShowScheduleSegment: props.onRequestScheduleHandoff !== undefined || hasScheduleContent,
    effectivePostMode,
    handleSelectPlanning: (): void => {
      selectPostMode('planning');
      if (!hasPlanContent) props.onRequestPlanHandoff?.();
    },
    handleSelectMemory: (): void => {
      selectPostMode('memory');
      if (!(props.hasAdrDraft ?? false) && !adrDraftBusy && adrReceipt === null) {
        props.onRequestAdrDraft?.();
      }
    },
    handleSelectSchedule: (): void => {
      selectPostMode('schedule');
      if (!hasScheduleContent) props.onRequestScheduleHandoff?.();
    },
  };
}

function useArenaViewState(
  sessionId: string | null,
  externalReq: DiscussionArenaViewProps['externalRightTabRequest'],
) {
  const [participantFilter, setParticipantFilter] = useState<string>('all');
  const [readingTurnSeq, setReadingTurnSeq] = useState<number | null>(null);
  const [expandedPriorRounds, setExpandedPriorRounds] = useState<ReadonlySet<number>>(
    () => new Set(),
  );
  const [rightTab, setRightTab] = useState<DiscussionLiveSidebarTab>('summary');
  const [handledRightTabNonce, setHandledRightTabNonce] = useState<number | null>(null);
  const [sidebarOpenOnNarrow, setSidebarOpenOnNarrow] = useState(false);
  const [manualRecoverySessionId, setManualRecoverySessionId] = useState<string | null>(null);
  const [mockupCompareOpen, setMockupCompareOpen] = useState(false);
  const [lastSessionId, setLastSessionId] = useState<string | null>(sessionId);

  if (sessionId !== lastSessionId) {
    setLastSessionId(sessionId);
    setReadingTurnSeq(null);
    setParticipantFilter('all');
    setExpandedPriorRounds(new Set());
    setMockupCompareOpen(false);
  }
  const req = externalReq ?? null;
  if (req !== null && req.nonce !== handledRightTabNonce) {
    setHandledRightTabNonce(req.nonce);
    const mapped = mapExternalRightTab(req.tab);
    if (rightTab !== mapped) setRightTab(mapped);
  }

  return {
    participantFilter,
    setParticipantFilter,
    readingTurnSeq,
    setReadingTurnSeq,
    expandedPriorRounds,
    setExpandedPriorRounds,
    rightTab,
    setRightTab,
    sidebarOpenOnNarrow,
    setSidebarOpenOnNarrow,
    manualRecoverySessionId,
    setManualRecoverySessionId,
    mockupCompareOpen,
    setMockupCompareOpen,
  };
}

function exportArenaMarkdown(props: DiscussionArenaViewProps): void {
  const markdown = buildDiscussionMarkdownExport({
    title: props.sessionTitle ?? props.goal,
    goal: props.goal,
    workspaceName: props.activeWorkspaceName,
    models: props.models,
    turns: props.turns,
    conclusion: props.conclusion,
    spec: props.multiparty?.spec,
    currentBaseline: props.multiparty?.currentBaseline,
    outcomeAxes: props.multiparty?.outcomeAxes,
    resolutionDrafts: props.multiparty?.resolutionDrafts,
    participantFailures: props.multiparty?.participantFailures,
    assistantReceipts: props.multiparty?.assistantReceipts,
  });
  downloadDiscussionMarkdown(
    sanitizeDiscussionExportFilename(props.sessionTitle ?? props.goal),
    markdown,
  );
}

/** Ref-free arena view-model hook; DOM scroll/focus callbacks are bound by `DiscussionArenaView`. */
export function useDiscussionArenaViewModel(props: DiscussionArenaViewProps) {
  const reduceMotion = useReducedMotion() === true;
  const sessionId = props.sessionId ?? null;
  const state = useArenaViewState(sessionId, props.externalRightTabRequest);

  useArenaEscapeListener(state.readingTurnSeq, () => {
    state.setReadingTurnSeq(null);
  });

  const derived = useDiscussionArenaDerivedData(
    props,
    state.participantFilter,
    state.manualRecoverySessionId,
  );
  const postConclusion = useArenaPostConclusionState(props);
  const readingEntryIndex =
    state.readingTurnSeq !== null
      ? derived.allTurnMetas.findIndex((entry) => entry.meta.turnSeq === state.readingTurnSeq)
      : -1;
  const readingEntry =
    readingEntryIndex >= 0 ? (derived.allTurnMetas[readingEntryIndex] ?? null) : null;
  const latestTurnSeq = derived.allTurnMetas.at(-1)?.meta.turnSeq ?? null;
  const onForkLatest =
    latestTurnSeq !== null && props.onOpenForkModal !== undefined
      ? (): void => {
          props.onOpenForkModal?.(latestTurnSeq);
        }
      : undefined;

  const handleExportMarkdown = (): void => {
    exportArenaMarkdown(props);
  };
  const togglePriorRound = (roundIndex: number): void => {
    state.setExpandedPriorRounds((prev) => {
      const next = new Set(prev);
      if (next.has(roundIndex)) next.delete(roundIndex);
      else next.add(roundIndex);
      return next;
    });
  };

  return {
    reduceMotion,
    sessionId,
    needsModelSwap: derived.lifecycle.needsModelSwap,
    sidebarOpenOnNarrow: state.sidebarOpenOnNarrow,
    showInterventionBox: readingEntry === null,
    showMockupCompare: state.mockupCompareOpen && derived.arenaMockups.length > 0,
    arenaMockups: derived.arenaMockups,
    setReadingTurnSeq: state.setReadingTurnSeq,
    setManualRecoverySessionId: state.setManualRecoverySessionId,
    closeMockupCompare: () => {
      state.setMockupCompareOpen(false);
    },
    headerProps: buildArenaHeaderProps({
      props,
      derived,
      participantFilter: state.participantFilter,
      sidebarOpenOnNarrow: state.sidebarOpenOnNarrow,
      onForkLatest,
      setMockupCompareOpen: state.setMockupCompareOpen,
      setParticipantFilter: state.setParticipantFilter,
      onToggleNarrowSidebar: () => {
        state.setSidebarOpenOnNarrow((prev) => !prev);
      },
      onResumeDiscussion: NOOP,
      onExportMarkdown: handleExportMarkdown,
    }),
    sidebarProps: buildArenaSidebarProps({
      props,
      derived,
      sessionId,
      rightTab: state.rightTab,
      setRightTab: state.setRightTab,
      readingTurnSeq: state.readingTurnSeq,
      onOpenFullTurn: NOOP,
    }),
    feedData: buildArenaFeedData({
      props,
      derived,
      postConclusion,
      sessionId,
      reduceMotion,
      readingEntryIndex,
      readingEntry,
      expandedPriorRounds: state.expandedPriorRounds,
      onOpenFullTurn: NOOP,
      onExportMarkdown: handleExportMarkdown,
      onOpenSourcesTab: () => {
        state.setRightTab('sources');
        state.setSidebarOpenOnNarrow(true);
        props.onOpenSourcesSidebar?.();
      },
      onTogglePriorRound: togglePriorRound,
      onCloseReader: () => {
        state.setReadingTurnSeq(null);
      },
      onToggleModelSwap: () => {
        state.setManualRecoverySessionId((prev) => (prev === sessionId ? null : sessionId));
      },
      onSteerStopped: NOOP,
    }),
  };
}
