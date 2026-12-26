import type { ReactElement, ReactNode, RefObject } from 'react';
import type {
  DiscussionMultipartySessionFields,
  ResumeDiscussionSessionRequest,
} from '../../api/types';
import type { ModelAvailability } from '../../config/modelAvailability';
import { ArenaLifecycleBanners } from './DiscussionArenaBanners';
import {
  ArenaFocusedIssueBanner,
  ArenaLiveSpeakersList,
  ArenaPostConclusionPane,
  ArenaRoundGroupsList,
  ArenaSourcesSidebarHint,
  type ArenaRoundGroupEntry,
} from './DiscussionArenaFeedSections';
import { DiscussionArenaFullTurnReader } from './DiscussionArenaFullTurnReader';
import {
  DiscussionConclusionSection,
  type DiscussionPostConclusionMode,
  type DiscussionStepLiveTrace,
} from './DiscussionArenaLiveTraceCard';
import {
  DiscussionMultipartyPauseBanner,
  DiscussionResumeRecoveryBar,
} from './DiscussionMultipartyPauseBanner';
import { DiscussionOutcomePanel } from './DiscussionOutcomePanel';
import type { DiscussionTurnEditorialMeta } from './discussionArenaPresentation';
import type { ArenaLifecycleFlags } from './discussionArenaViewHelpers';
import type { DiscussionPlanningProgress } from './discussionPlanningHelpers';
import type { IncompatibleResumeErrorInfo } from './discussionRoomMultipartyHelpers';
import {
  formatActiveModelsKey,
  type DiscussionEffectsMap,
  type DiscussionModelsMap,
} from './discussionRoundtableSeats';
import type {
  DiscussionActiveStep,
  DiscussionAdrReceipt,
  DiscussionAppliedPersonas,
  DiscussionEpochCompletion,
  DiscussionInterventionReceipt,
  DiscussionParticipantRole,
  DiscussionPendingExtension,
  DiscussionTurn,
} from './runDiscussion';

export interface DiscussionArenaFeedData {
  readonly sessionId: string | null;
  readonly activeWorkspaceName: string | null;
  readonly requestId: string;
  readonly running: boolean;
  readonly canRun: boolean;
  readonly reduceMotion: boolean;
  readonly models: DiscussionModelsMap;
  readonly effects: DiscussionEffectsMap;
  readonly appliedPersonas?: DiscussionAppliedPersonas | undefined;
  readonly quotaExhaustedRole: DiscussionParticipantRole | null;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly multiparty?: DiscussionMultipartySessionFields | undefined;
  readonly turns: readonly DiscussionTurn[];
  readonly allTurnMetas: readonly {
    readonly turn: DiscussionTurn;
    readonly meta: DiscussionTurnEditorialMeta;
  }[];
  readonly readingEntryIndex: number;
  readonly readingEntry: {
    readonly turn: DiscussionTurn;
    readonly meta: DiscussionTurnEditorialMeta;
  } | null;
  readonly focusedIssueBanner: {
    readonly indexLabel: string;
    readonly issue: { readonly title: string };
  } | null;
  readonly roundGroups: readonly ArenaRoundGroupEntry[];
  readonly expandedPriorRounds: ReadonlySet<number>;
  readonly focusedTurnSeq: number | null;
  readonly effectiveActiveSteps: readonly DiscussionActiveStep[];
  readonly activeStepElapsedLabel: string;
  readonly resolveStepTrace: (stepIndex: number) => DiscussionStepLiveTrace;
  readonly conclusion: DiscussionTurn | undefined;
  readonly unavailableMessage: string | null;
  readonly resultError: string | undefined;
  readonly lifecycle: ArenaLifecycleFlags;
  readonly lastInterventionReceipt: DiscussionInterventionReceipt | null;
  readonly pendingExtension: DiscussionPendingExtension | null;
  readonly extensionDecisionBusy: boolean;
  readonly resumeBusy: boolean;
  readonly recoveryResumeHandler:
    | ((models: DiscussionModelsMap, effects: DiscussionEffectsMap) => Promise<void>)
    | null;
  readonly hasResumeHandler: boolean;
  readonly onResumeMultiparty?:
    | ((request: ResumeDiscussionSessionRequest) => Promise<void>)
    | undefined;
  readonly incompatibleResumeError: IncompatibleResumeErrorInfo | null;
  readonly forkBusy: boolean;
  readonly adrReceipt: DiscussionAdrReceipt | null;
  readonly latestCompletion: DiscussionEpochCompletion | null;
  readonly canShowPlanningSegment: boolean;
  readonly canShowMemorySegment: boolean;
  readonly canShowScheduleSegment: boolean;
  readonly hasPlanContent: boolean;
  readonly hasMemoryContent: boolean;
  readonly hasScheduleContent: boolean;
  readonly scheduleSaved: boolean;
  readonly effectivePostMode: DiscussionPostConclusionMode | null;
  readonly planningBusy: boolean;
  readonly planningProgress: DiscussionPlanningProgress | null;
  readonly defaultPlanningProgress: DiscussionPlanningProgress;
  readonly handoffError: string | null;
  readonly handoffSection: ReactNode;
  readonly memorySection: ReactNode;
  readonly scheduleSection: ReactNode;
  readonly totalSourceCount: number;
  readonly onCloseReader: () => void;
  readonly onOpenFullTurn: (turnSeq: number) => void;
  readonly onOpenForkModal?: ((upToTurnSeq: number) => void) | undefined;
  readonly onTogglePriorRound: (roundIndex: number) => void;
  readonly onSubmitExtensionDecision?:
    | ((approve: boolean, extraRounds?: number) => Promise<void> | void)
    | undefined;
  readonly onQuickResume: () => void;
  readonly onToggleModelSwap: () => void;
  readonly onSteerStopped: () => void;
  readonly onRestartDiscussion: () => void;
  readonly onBackToSetup: () => void;
  readonly onForkWithCurrentPromptBundle?: (() => Promise<void>) | undefined;
  readonly onExportMarkdown: () => void;
  readonly onSelectPlanning: () => void;
  readonly onSelectMemory: () => void;
  readonly onSelectSchedule: () => void;
  readonly onCancelPlanHandoff?: (() => void) | undefined;
  readonly onRequestPlanHandoff?: (() => void) | undefined;
  readonly onOpenSourcesTab: () => void;
}

export interface DiscussionArenaFeedColumnProps {
  readonly feedScrollRef: RefObject<HTMLDivElement | null>;
  readonly endOfFeedRef: RefObject<HTMLDivElement | null>;
  readonly recoverySectionRef: RefObject<HTMLElement | null>;
  readonly data: DiscussionArenaFeedData;
}

function ArenaReaderContent({ data }: { readonly data: DiscussionArenaFeedData }): ReactElement | null {
  if (data.readingEntry === null) return null;
  const prevTurnSeq =
    data.readingEntryIndex > 0
      ? (data.allTurnMetas[data.readingEntryIndex - 1]?.meta.turnSeq ?? null)
      : null;
  const nextTurnSeq =
    data.readingEntryIndex >= 0 && data.readingEntryIndex + 1 < data.allTurnMetas.length
      ? (data.allTurnMetas[data.readingEntryIndex + 1]?.meta.turnSeq ?? null)
      : null;
  return (
    <DiscussionArenaFullTurnReader
      turn={data.readingEntry.turn}
      meta={data.readingEntry.meta}
      prevTurnSeq={prevTurnSeq}
      nextTurnSeq={nextTurnSeq}
      running={data.running}
      onBackToFeed={data.onCloseReader}
      onNavigateTurn={data.onOpenFullTurn}
      onOpenForkModal={data.onOpenForkModal}
    />
  );
}

function ArenaFooterOutcomeSection({
  data,
}: {
  readonly data: DiscussionArenaFeedData;
}): ReactElement {
  const hasWorkspace =
    data.activeWorkspaceName !== null && data.activeWorkspaceName.trim().length > 0;
  const conclusionTurnSeq = data.conclusion?.turnSeq ?? data.turns.length;
  return (
    <>
      <DiscussionOutcomePanel
        outcomeAxes={data.multiparty?.outcomeAxes}
        spec={data.multiparty?.spec}
        hasWorkspace={hasWorkspace}
        onExportMarkdown={data.onExportMarkdown}
        onOpenLongTermMemory={data.canShowMemorySegment ? data.onSelectMemory : undefined}
      />

      {data.conclusion !== undefined ? (
        <DiscussionConclusionSection
          conclusion={data.conclusion}
          conclusionTurnSeq={conclusionTurnSeq}
          isFocused={data.focusedTurnSeq === conclusionTurnSeq}
          latestCompletion={data.latestCompletion}
          appliedPersonas={data.appliedPersonas}
          adrReceipt={data.adrReceipt}
          running={data.running}
          canRun={data.canRun}
          reduceMotion={data.reduceMotion}
          canShowPlanningSegment={data.canShowPlanningSegment}
          canShowMemorySegment={data.canShowMemorySegment}
          canShowScheduleSegment={data.canShowScheduleSegment}
          hasPlanContent={data.hasPlanContent}
          hasMemoryContent={data.hasMemoryContent}
          hasScheduleContent={data.hasScheduleContent}
          scheduleSaved={data.scheduleSaved}
          effectivePostMode={data.effectivePostMode}
          onSelectPlanning={data.onSelectPlanning}
          onSelectMemory={data.onSelectMemory}
          onSelectSchedule={data.onSelectSchedule}
          onExportMarkdown={data.onExportMarkdown}
          onOpenFullTurn={data.onOpenFullTurn}
          onOpenForkModal={data.onOpenForkModal}
        />
      ) : null}

      <ArenaPostConclusionPane
        effectivePostMode={data.effectivePostMode}
        handoffSection={data.handoffSection}
        planningBusy={data.planningBusy}
        defaultPlanningProgress={data.defaultPlanningProgress}
        planningProgress={data.planningProgress}
        handoffError={data.handoffError}
        memorySection={data.memorySection}
        scheduleSection={data.scheduleSection}
        onCancelPlanHandoff={data.onCancelPlanHandoff}
        onRequestPlanHandoff={data.onRequestPlanHandoff}
      />
    </>
  );
}

export function DiscussionArenaFeedColumn({
  feedScrollRef,
  endOfFeedRef,
  recoverySectionRef,
  data,
}: DiscussionArenaFeedColumnProps): ReactElement {
  const showMultipartyBanner =
    (data.onResumeMultiparty !== undefined || data.incompatibleResumeError !== null) && !data.running;
  const showSourcesHint = !data.running && data.turns.length > 0 && data.totalSourceCount > 0;

  return (
    <div
      data-testid="discussion-arena-content"
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--background)]"
    >
      <div ref={feedScrollRef} className="codex-scroll flex-1 overflow-y-auto px-8 py-6">
        {data.readingEntry !== null ? (
          <ArenaReaderContent data={data} />
        ) : (
          <div className="w-full space-y-5">
            {data.focusedIssueBanner !== null ? (
              <ArenaFocusedIssueBanner
                indexLabel={data.focusedIssueBanner.indexLabel}
                title={data.focusedIssueBanner.issue.title}
              />
            ) : null}

            <ArenaRoundGroupsList
              roundGroups={data.roundGroups}
              expandedPriorRounds={data.expandedPriorRounds}
              focusedTurnSeq={data.focusedTurnSeq}
              running={data.running}
              onTogglePriorRound={data.onTogglePriorRound}
              onOpenFullTurn={data.onOpenFullTurn}
              onOpenForkModal={data.onOpenForkModal}
            />

            {data.running && data.effectiveActiveSteps.length > 0 ? (
              <ArenaLiveSpeakersList
                activeSteps={data.effectiveActiveSteps}
                hasRoundGroups={data.roundGroups.length > 0}
                activeStepElapsedLabel={data.activeStepElapsedLabel}
                spec={data.multiparty?.spec}
                appliedPersonas={data.appliedPersonas}
                resolveStepTrace={data.resolveStepTrace}
              />
            ) : null}

            <ArenaLifecycleBanners
              lastInterventionReceipt={data.lastInterventionReceipt}
              pendingExtension={data.pendingExtension}
              extensionDecisionBusy={data.extensionDecisionBusy}
              onSubmitExtensionDecision={data.onSubmitExtensionDecision}
              showErrorAlert={data.lifecycle.showErrorAlert}
              unavailableMessage={data.unavailableMessage}
              resultError={data.resultError}
              requestId={data.requestId}
              showStoppedBanner={data.lifecycle.showStoppedBanner}
              turnCount={data.turns.length}
              needsModelSwap={data.lifecycle.needsModelSwap}
              isResumable={data.lifecycle.isResumable}
              running={data.running}
              resumeBusy={data.resumeBusy}
              canRun={data.canRun}
              isRecoveryBarExpanded={data.recoveryResumeHandler !== null}
              hasResumeHandler={data.hasResumeHandler}
              onQuickResume={data.onQuickResume}
              onToggleModelSwap={data.onToggleModelSwap}
              onSteerStopped={data.onSteerStopped}
              onRestartDiscussion={data.onRestartDiscussion}
              onBackToSetup={data.onBackToSetup}
            />

            {showMultipartyBanner ? (
              <DiscussionMultipartyPauseBanner
                pauseReason={data.multiparty?.pauseReason}
                pauseMessage={data.unavailableMessage}
                participantFailures={data.multiparty?.participantFailures ?? []}
                budget={data.multiparty?.budget}
                spec={data.multiparty?.spec}
                busy={data.resumeBusy}
                onResumeMultiparty={data.onResumeMultiparty}
                incompatibleResumeError={data.incompatibleResumeError}
                forkBusy={data.forkBusy}
                onForkWithCurrentPromptBundle={data.onForkWithCurrentPromptBundle}
              />
            ) : null}

            {data.recoveryResumeHandler !== null ? (
              <DiscussionResumeRecoveryBar
                key={`${String(data.sessionId)}:${formatActiveModelsKey(data.models)}:${String(data.quotaExhaustedRole)}`}
                sectionRef={recoverySectionRef}
                initialModels={data.models}
                initialEffects={data.effects}
                quotaExhaustedRole={data.quotaExhaustedRole}
                availabilityMap={data.availabilityMap}
                busy={data.resumeBusy}
                onResume={data.recoveryResumeHandler}
              />
            ) : null}

            <ArenaFooterOutcomeSection data={data} />

            {showSourcesHint ? (
              <ArenaSourcesSidebarHint
                totalSourceCount={data.totalSourceCount}
                onOpenSourcesTab={data.onOpenSourcesTab}
              />
            ) : null}

            <div ref={endOfFeedRef} className="h-4" />
          </div>
        )}
      </div>
    </div>
  );
}
