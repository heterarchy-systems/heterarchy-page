import { useEffect, useState, type Dispatch, type ReactElement, type SetStateAction } from 'react';
import { motion } from 'motion/react';
import { useTranslation } from 'react-i18next';
import type { ExecutionModelModeControl } from './ExecutionModelModePicker';
import type {
  ConsoleDagRunConvergenceResponse,
  ForgeDagProgressResponse,
} from '../../api/types';
import type {
  ApprovalMode,
  DagRunHistoryItem,
  DagRunView,
  DagStateView,
  StreamDisplayState,
} from '../types/uiModels';
import { formatElapsedDuration } from '../workspace/runListFormat';
import type { ComposerAgentSlotSpec } from './orchestrationPromptBuilders';
import { DagRunAcceptanceLedger } from './DagRunAcceptanceLedger';
import {
  DagCompletedBannerSection,
  DagStudioAlertBanners,
  DagStudioEmptyState,
} from './dag-studio/DagStudioBanners';
import { DagStudioEscalationSlot } from './dag-studio/DagStudioEscalationSlot';
import { buildDagNodeSubagentsToggleHandler } from './dag-studio/dagStudioGraphHelpers';
import { DagStudioHeaderBar } from './dag-studio/DagStudioHeaderBar';
import { DagStudioHybridShell } from './dag-studio/DagStudioHybridShell';
import {
  emptyStreamPlaceholderText,
  extractNodeModelSubtitle,
  humanNodeVerdict,
  resolveDagStreamStatusLabel,
  resolveStreamHeaderBadge,
} from './dag-studio/dagStudioStatusHelpers';
import {
  defaultRunStudioSelection,
  deriveDagStudioViewModel,
  type RunScopedStudioSelection,
} from './dag-studio/dagStudioViewModel';
import { isEdgeSeqAvailableInRound } from './dag-studio/hybridStudioModel';
import { useDagShutdownControl } from './dag-studio/useDagShutdownControl';

export interface DagStudioCanvasViewProps {
  readonly dagState: DagStateView;
  readonly dagHistory: readonly DagRunHistoryItem[];
  readonly activeDagRunId: string | null;
  readonly selectedNodeId: string | null;
  /** Authoritative Orchestration/Forge DAG progress (Stopped/Verified per node, Settled per DAG). */
  readonly dagProgress?: ForgeDagProgressResponse | null | undefined;
  readonly dagProgressLoading?: boolean | undefined;
  readonly dagProgressError?: string | null | undefined;
  readonly gateError?: string | null | undefined;
  readonly onRefreshDagProgress?: (() => void) | undefined;
  /** Optional backing DAG run view for projected-wave DAG event/prompt context. */
  readonly linkedDagRun?: DagRunView | null | undefined;
  readonly stream: StreamDisplayState | null;
  readonly dagAgentCount?: number | undefined;
  readonly onChangeDagAgentCount?: ((count: number) => void) | undefined;
  readonly excludedModelIds?: readonly string[] | undefined;
  readonly modelMode?: ExecutionModelModeControl | undefined;
  readonly onChangeExcludedModelIds?: ((next: readonly string[]) => void) | undefined;
  readonly agentSlots?: readonly ComposerAgentSlotSpec[] | undefined;
  readonly onChangeAgentSlots?: ((next: readonly ComposerAgentSlotSpec[]) => void) | undefined;
  readonly onToggleNodeSubagents?: ((nodeId: string) => void) | undefined;
  readonly isPaused?: boolean | undefined;
  readonly onPauseDagRun?: (() => void | Promise<void>) | undefined;
  readonly onRetryFromStage?: ((waveIndex: number, nodeId?: string) => void | Promise<void>) | undefined;
  /** Explicit flag indicating a 3-Wave standalone projected DAG run (auto-inferred if omitted). */
  readonly isProjectedWaveRun?: boolean | undefined;
  /** Whether the current window is actively orchestrating a wave dispatch loop. */
  readonly isDispatchingWave?: boolean | undefined;
  readonly mutationsLocked?: boolean | undefined;
  readonly isConverging?: boolean | undefined;
  readonly isSettling?: boolean | undefined;
  readonly onConvergeCandidate?: (() => Promise<void>) | undefined;
  readonly onForgeSettle?: (() => Promise<void>) | undefined;
  readonly onSelectDagRun: (dagRunId: string, goalId: string) => void;
  readonly onSelectNode: (nodeId: string) => void;
  readonly onShutdownDagRun?: ((dagRunId: string) => void | Promise<void>) | undefined;
  readonly onDeleteDagRun?: ((dagRunId: string) => void) | undefined;
  readonly approvalMode?: ApprovalMode | undefined;
  readonly onChangeApprovalMode?: ((next: ApprovalMode) => void) | undefined;
  readonly onBackToConversation: () => void;
  readonly convergenceProjection?: ConsoleDagRunConvergenceResponse | null | undefined;
  readonly embeddedInExecutions?: boolean | undefined;
  readonly onRequestEdgeReceipt?: ((eventSeq: number) => void) | undefined;
  readonly onOpenDecisionInbox?: ((dagRunId: string) => void) | undefined;
  readonly online?: boolean | undefined;
  readonly onResumeDagRun?: ((workspaceId: string, dagRunId: string, signal?: AbortSignal) => Promise<void>) | undefined;
  readonly onAbortDagRun?: ((workspaceId: string, dagRunId: string, signal?: AbortSignal) => Promise<void>) | undefined;
}

function normalizeCanvasOptions(props: DagStudioCanvasViewProps) {
  return {
    isPaused: props.isPaused === true,
    linkedDagRun: props.linkedDagRun ?? null,
    convergenceProjection: props.convergenceProjection ?? null,
    embeddedInExecutions: props.embeddedInExecutions === true,
    mutationsLocked: props.mutationsLocked === true,
    dagProgressLoading: props.dagProgressLoading === true,
    isConverging: props.isConverging === true,
    isSettling: props.isSettling === true,
    gateError: props.gateError ?? null,
    dagProgressError: props.dagProgressError ?? null,
  };
}

function useLiveRunClock(isRunActive: boolean): number {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    if (!isRunActive) return undefined;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [isRunActive]);
  return nowMs;
}

function useRunScopedStudioSelection(params: {
  readonly currentRunId: string;
  readonly vmNodes: ReturnType<typeof deriveDagStudioViewModel>['nodes'];
  readonly vmAllEdges: ReturnType<typeof deriveDagStudioViewModel>['allEdges'];
  readonly hybridEdges: ReturnType<typeof deriveDagStudioViewModel>['hybridModel']['edges'];
  readonly linkedDagRun: DagRunView | null;
  readonly convergenceProjection: ConsoleDagRunConvergenceResponse | null;
  readonly onRequestEdgeReceipt: ((eventSeq: number) => void) | undefined;
  readonly setSelectionState: Dispatch<SetStateAction<RunScopedStudioSelection>>;
}) {
  const updateRunSelection = (
    updater: (current: RunScopedStudioSelection) => RunScopedStudioSelection,
  ): void => {
    params.setSelectionState((prev) =>
      updater(
        prev.runId === params.currentRunId
          ? prev
          : defaultRunStudioSelection(params.currentRunId),
      ),
    );
  };

  const handleSelectRound = (roundOrdinal: number): void => {
    updateRunSelection((cur) => {
      const keepEdge =
        cur.selectedEdgeSeq !== null &&
        isEdgeSeqAvailableInRound({
          eventSeq: cur.selectedEdgeSeq,
          nodes: params.vmNodes,
          edges: params.vmAllEdges,
          linkedDagRun: params.linkedDagRun,
          convergenceProjection: params.convergenceProjection,
          roundOrdinal,
        });
      return {
        ...cur,
        selectedRoundOrdinal: roundOrdinal,
        selectedEdgeSeq: keepEdge ? cur.selectedEdgeSeq : null,
      };
    });
  };

  const handleSelectEdgeSeq = (seq: number | null): void => {
    updateRunSelection((cur) => ({ ...cur, selectedEdgeSeq: seq }));
    if (seq === null) return;
    const targetEdge = params.hybridEdges.find((edge) => edge.eventSeq === seq);
    if (targetEdge !== undefined && targetEdge.receipt === null) {
      params.onRequestEdgeReceipt?.(seq);
    }
  };

  return { updateRunSelection, handleSelectRound, handleSelectEdgeSeq };
}

/**
 * Dedicated frameless DAG Studio workspace.
 * Displays clean horizontal stage pipelines, stage-level pause/retry/shutdown controls,
 * and an expansive unified live execution stream workspace without nested box clutter.
 */
export function DagStudioCanvasView(props: DagStudioCanvasViewProps): ReactElement {
  const { t } = useTranslation();
  const opts = normalizeCanvasOptions(props);
  const [selectionState, setSelectionState] = useState<RunScopedStudioSelection>(() =>
    defaultRunStudioSelection(''),
  );

  const vm = deriveDagStudioViewModel({
    t,
    dagState: props.dagState,
    dagHistory: props.dagHistory,
    activeDagRunId: props.activeDagRunId,
    selectedNodeId: props.selectedNodeId,
    dagProgress: props.dagProgress,
    linkedDagRun: opts.linkedDagRun,
    isPaused: opts.isPaused,
    isProjectedWaveRunProp: props.isProjectedWaveRun,
    isDispatchingWave: props.isDispatchingWave,
    convergenceProjection: opts.convergenceProjection,
    selectionState,
  });

  const { updateRunSelection, handleSelectRound, handleSelectEdgeSeq } =
    useRunScopedStudioSelection({
      currentRunId: vm.currentRunId,
      vmNodes: vm.nodes,
      vmAllEdges: vm.allEdges,
      hybridEdges: vm.hybridModel.edges,
      linkedDagRun: opts.linkedDagRun,
      convergenceProjection: opts.convergenceProjection,
      onRequestEdgeReceipt: props.onRequestEdgeReceipt,
      setSelectionState,
    });

  const shutdown = useDagShutdownControl({
    currentRunId: vm.currentRunId,
    isRunAborted: vm.isRunAborted,
    onShutdownDagRun: props.onShutdownDagRun,
  });

  const nowMs = useLiveRunClock(vm.executionState.isRunActive);
  const elapsedFormatted = formatElapsedDuration(
    vm.currentDagRun?.timestampMs,
    vm.currentDagRun?.endedAtMs,
    nowMs,
  );
  const subagentsToggleHandler = buildDagNodeSubagentsToggleHandler({
    onToggleNodeSubagents: props.onToggleNodeSubagents,
    onChangeAgentSlots: props.onChangeAgentSlots,
    agentSlots: props.agentSlots,
    nodes: vm.nodes,
    stageIndexByNodeId: vm.stageIndexByNodeId,
    stageCount: vm.layers.length,
  });

  return (
    <section
      aria-label={t('dag.studio.regionAria')}
      data-testid="dag-studio-canvas-view"
      className="@container flex-1 flex flex-col min-h-0 overflow-y-auto codex-scroll px-6 lg:px-8 pt-5 pb-3 bg-[var(--background)]"
    >
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="flex flex-1 min-h-0 flex-col w-full max-w-none gap-5"
      >
        <DagStudioHeaderBar
          embeddedInExecutions={opts.embeddedInExecutions}
          title={vm.title}
          inlineRunStatus={vm.executionState.inlineRunStatus}
          canonicalVerdict={vm.canonicalVerdict}
          totalNodes={vm.nodes.length}
          verifiedNodes={vm.verifiedNodes}
          progressRatio={vm.progressRatio}
          elapsedFormatted={elapsedFormatted}
          isShutdownRequesting={shutdown.isShutdownRequesting}
          isPaused={opts.isPaused}
          isRunActive={vm.executionState.isRunActive}
          isRunAborted={vm.isRunAborted}
          isFlowCompleted={vm.executionState.isFlowCompleted}
          isAwaitingWaveResume={vm.executionState.isAwaitingWaveResume}
          isProjectedWaveRun={vm.isProjectedWaveRun}
          mutationsLocked={opts.mutationsLocked}
          studioViewMode={vm.scopedSelection.studioViewMode}
          approvalMode={props.approvalMode}
          dagProgressLoading={opts.dagProgressLoading}
          isConverging={opts.isConverging}
          isSettling={opts.isSettling}
          retryTarget={vm.executionState.retryTarget}
          deleteTargetId={vm.deleteTargetId}
          onBackToConversation={props.onBackToConversation}
          onChangeStudioViewMode={(nextMode) => {
            updateRunSelection((cur) => ({ ...cur, studioViewMode: nextMode }));
          }}
          onChangeApprovalMode={props.onChangeApprovalMode}
          onRefreshDagProgress={props.onRefreshDagProgress}
          onConvergeCandidate={props.onConvergeCandidate}
          onForgeSettle={props.onForgeSettle}
          onRetryFromStage={props.onRetryFromStage}
          onPauseDagRun={props.onPauseDagRun}
          onTriggerShutdown={
            props.onShutdownDagRun !== undefined ? shutdown.handleTriggerShutdown : undefined
          }
          onDeleteDagRun={props.onDeleteDagRun}
        />

        <DagStudioAlertBanners
          shutdownErrorMessage={shutdown.shutdownErrorMessage}
          gateError={opts.gateError}
          dagProgressError={opts.dagProgressError}
        />

        <DagStudioEscalationSlot
          embeddedInExecutions={opts.embeddedInExecutions}
          linkedDagRun={opts.linkedDagRun}
          convergenceProjection={opts.convergenceProjection}
          online={props.online}
          onResumeRun={props.onResumeDagRun}
          onAbortRun={props.onAbortDagRun}
          onOpenDecisionInbox={props.onOpenDecisionInbox}
        />

        <DagCompletedBannerSection
          isFlowCompleted={vm.executionState.isFlowCompleted}
          linkedDagRun={opts.linkedDagRun}
          stageCount={vm.layers.length}
          verifiedNodes={vm.verifiedNodes}
          totalNodes={vm.nodes.length}
          elapsedFormatted={elapsedFormatted}
          onOpenConversation={props.onBackToConversation}
        />

        <DagRunAcceptanceLedger run={opts.linkedDagRun} />

        {vm.nodes.length === 0 ? (
          <DagStudioEmptyState onBackToConversation={props.onBackToConversation} />
        ) : (
          <DagStudioHybridShell
            studioViewMode={vm.scopedSelection.studioViewMode}
            currentRunId={vm.currentRunId}
            nodes={vm.nodes}
            edges={vm.allEdges}
            layers={vm.layers}
            stageIndexByNodeId={vm.stageIndexByNodeId}
            nodeTitleById={vm.nodeTitleById}
            selectedNode={vm.selectedNode}
            selectedNodeId={props.selectedNodeId}
            selectedEdgeSeq={vm.scopedSelection.selectedEdgeSeq}
            roleFilter={vm.scopedSelection.roleFilter}
            hybridModel={vm.hybridModel}
            isPaused={opts.isPaused}
            isRunAborted={vm.isRunAborted}
            isRunActive={vm.executionState.isRunActive}
            isDispatchingWave={props.isDispatchingWave}
            mutationsLocked={opts.mutationsLocked}
            stream={props.stream}
            linkedDagRun={opts.linkedDagRun}
            agentSlots={props.agentSlots}
            approvalMode={props.approvalMode}
            nodeStatusOf={vm.nodeStatusOf}
            humanNodeVerdict={(status, projected) => humanNodeVerdict(t, status, projected)}
            extractModelSubtitle={extractNodeModelSubtitle}
            resolveStreamHeaderBadge={(status, aborted, offset) =>
              resolveStreamHeaderBadge(t, status, aborted, offset)
            }
            emptyStreamPlaceholderText={(status) => emptyStreamPlaceholderText(t, status)}
            resolveDagStreamStatusLabel={(aborted, paused, fallback) =>
              resolveDagStreamStatusLabel(t, aborted, paused, fallback)
            }
            onChangeRoleFilter={(next) => {
              updateRunSelection((cur) => ({ ...cur, roleFilter: next }));
            }}
            onSelectRound={handleSelectRound}
            onSelectNode={props.onSelectNode}
            onSelectEdgeSeq={handleSelectEdgeSeq}
            onToggleNodeSubagents={subagentsToggleHandler}
            onRetryFromStage={props.onRetryFromStage}
            onOpenDecisionInbox={props.onOpenDecisionInbox}
          />
        )}
      </motion.div>
    </section>
  );
}
