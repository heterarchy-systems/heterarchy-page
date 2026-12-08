import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { motion } from 'motion/react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { ExecutionModelModeControl } from './ExecutionModelModePicker';
import type {
  ForgeCanonicalDagStatus,
  ForgeDagProgressResponse,
  ForgeDashboardDagNode,
} from '../../api/types';
import { TW_BTN_PRIMARY, TW_BTN_SECONDARY } from '../../styles/twTokens';
import {
  AlertIcon,
  ArrowLeftIcon,
  PauseIcon,
  PlayIcon,
  RefreshIcon,
  StopSquareIcon,
  TrashIcon,
} from '../icons/MonolineIcons';
import type {
  ApprovalMode,
  DagNodeView,
  DagRunHistoryItem,
  DagRunView,
  DagStateView,
  StreamDisplayState,
} from '../types/uiModels';
import { ApprovalModePill } from '../common/ApprovalModePill';
import { FlowCompletionBanner } from '../common/FlowCompletionBanner';
import { formatElapsedDuration } from '../workspace/runListFormat';
import { extractCleanDagRunSummary } from './executionFlowCompletion';
import type { ComposerAgentSlotSpec } from './orchestrationPromptBuilders';
import { DagRunAcceptanceLedger } from './DagRunAcceptanceLedger';
import { DagNodeExecutionWorkspace } from './DagNodeExecutionWorkspace';
import {
  resolveDagNodeSubagentInfo,
  toggleDagNodeSubagentsInSlots,
} from './dagNodeSubagentSlots';
import {
  DagStudioStageGraph,
  STAGE_COL_WIDTH_PX,
  STAGE_CONNECTOR_WIDTH_PX,
  type DagNodeVerdictView,
  type EffectiveDagNodeStatus,
} from './DagStudioStageGraph';
import { resolveDagRunExecutionState } from './dagStageGraphLayout';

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
}

function ClockElapsedIcon({
  className = 'w-3.5 h-3.5',
}: {
  readonly className?: string;
}): ReactElement {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      className={className}
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="5.75" />
      <path d="M8 4.75V8l2.25 1.5" />
    </svg>
  );
}

function VerticalExpandIcon({
  className = 'w-3.5 h-3.5',
}: {
  readonly className?: string;
}): ReactElement {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      className={className}
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8 2.5v11" />
      <path d="M5.5 5L8 2.5 10.5 5" />
      <path d="M5.5 11L8 13.5 10.5 11" />
    </svg>
  );
}

function stratifyDagNodes(
  nodes: readonly DagNodeView[],
  edges: readonly { readonly upstream: string; readonly downstream: string }[],
): readonly (readonly DagNodeView[])[] {
  const upstreamByNode = new Map<string, string[]>();
  for (const node of nodes) {
    upstreamByNode.set(node.nodeId, [...node.waitingOn]);
  }
  for (const edge of edges) {
    const existing = upstreamByNode.get(edge.downstream);
    if (existing !== undefined && !existing.includes(edge.upstream)) {
      existing.push(edge.upstream);
    }
  }

  const depthCache = new Map<string, number>();
  const visiting = new Set<string>();

  const computeDepth = (nodeId: string): number => {
    const cached = depthCache.get(nodeId);
    if (cached !== undefined) {
      return cached;
    }
    if (visiting.has(nodeId)) {
      return 0;
    }
    visiting.add(nodeId);
    const upstreams = upstreamByNode.get(nodeId) ?? [];
    let maxParentDepth = -1;
    for (const parentId of upstreams) {
      if (upstreamByNode.has(parentId)) {
        maxParentDepth = Math.max(maxParentDepth, computeDepth(parentId));
      }
    }
    visiting.delete(nodeId);
    const depth = maxParentDepth + 1;
    depthCache.set(nodeId, depth);
    return depth;
  };

  const strataMap = new Map<number, DagNodeView[]>();
  for (const node of nodes) {
    const depth = computeDepth(node.nodeId);
    const bucket = strataMap.get(depth);
    if (bucket !== undefined) {
      bucket.push(node);
    } else {
      strataMap.set(depth, [node]);
    }
  }

  const sortedLayers = Array.from(strataMap.entries()).sort((a, b) => a[0] - b[0]);
  return sortedLayers.map(([, layerNodes]) =>
    [...layerNodes].sort((a, b) => a.ordinal - b.ordinal),
  );
}

type DagShutdownPhase =
  | { readonly kind: 'requesting'; readonly startedAtMs: number }
  | { readonly kind: 'error'; readonly message: string };

type NodeVerdictView = DagNodeVerdictView;

interface CanonicalSettlementVerdictView {
  readonly status: ForgeCanonicalDagStatus | 'stale';
  readonly label: string;
  readonly badgeClass: string;
}

function resolveEffectiveNodeStatus(
  node: DagNodeView,
  authoritativeNode: ForgeDashboardDagNode | undefined,
  hasAuthoritativeProgress: boolean,
  isRunAborted: boolean,
): EffectiveDagNodeStatus {
  if (authoritativeNode !== undefined) {
    // Node revision mismatch fails closed to unknown rather than showing stale proof.
    if (authoritativeNode.nodeRevision !== node.revision) {
      return 'unknown';
    }
    return authoritativeNode.status;
  }
  if (hasAuthoritativeProgress) {
    return 'unknown';
  }
  if (isRunAborted || node.lifecycle === 'cancelled' || node.status === 'cancelled') {
    return 'cancelled';
  }
  if (
    node.lifecycle === 'failed' ||
    node.status === 'failed' ||
    node.lifecycle === 'blocked' ||
    node.status === 'blocked'
  ) {
    return 'failed';
  }
  // Raw Forge `completed` without authoritative `dag-progress` verified evidence
  // MUST NOT be presented as DONE or VERIFIED.
  if (node.lifecycle === 'completed' || node.status === 'completed') {
    return 'unknown';
  }
  if (node.status === 'pending' || node.lifecycle === 'pending') {
    return 'pending';
  }
  return 'running';
}

function humanNodeVerdict(t: TFunction, status: EffectiveDagNodeStatus): NodeVerdictView {
  switch (status) {
    case 'verified':
      return {
        status,
        label: t('dag.verdict.verified'),
        shortLabel: t('dag.verdict.verifiedShort'),
        badgeClass: 'bg-[var(--success-soft)] text-[var(--success)]',
        dotClass: 'bg-[var(--success)]',
        accentVar: 'var(--success)',
      };
    case 'stopped':
      return {
        status,
        label: t('dag.verdict.stopped'),
        shortLabel: t('dag.verdict.stoppedShort'),
        badgeClass: 'bg-[var(--warning-soft)] text-[var(--warning)]',
        dotClass: 'bg-[var(--warning)]',
        accentVar: 'var(--warning)',
      };
    case 'running':
      return {
        status,
        label: t('dag.verdict.running'),
        shortLabel: t('dag.verdict.runningShort'),
        badgeClass: 'bg-[var(--link-soft)] text-[var(--link)]',
        dotClass: 'bg-[var(--link)]',
        accentVar: 'var(--link)',
      };
    case 'pending':
      return {
        status,
        label: t('dag.verdict.pending'),
        shortLabel: t('dag.verdict.pendingShort'),
        badgeClass: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
        dotClass: 'bg-[var(--border)]',
        accentVar: 'var(--muted-foreground)',
      };
    case 'failed':
      return {
        status,
        label: t('dag.verdict.failed'),
        shortLabel: t('dag.verdict.failedShort'),
        badgeClass: 'bg-[var(--error-soft)] text-[var(--error)]',
        dotClass: 'bg-[var(--error)]',
        accentVar: 'var(--error)',
      };
    case 'cancelled':
      return {
        status,
        label: t('dag.verdict.cancelled'),
        shortLabel: t('dag.verdict.cancelledShort'),
        badgeClass: 'bg-[var(--error-soft)] text-[var(--error)]',
        dotClass: 'bg-[var(--error)]',
        accentVar: 'var(--error)',
      };
    case 'unknown':
      return {
        status,
        label: t('dag.verdict.unknown'),
        shortLabel: t('dag.verdict.unknownShort'),
        badgeClass: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
        dotClass: 'bg-[var(--muted-foreground)]',
        accentVar: 'var(--muted-foreground)',
      };
  }
}

function canonicalSettlementVerdict(
  t: TFunction,
  progress: ForgeDagProgressResponse | null | undefined,
  matchesCurrent: boolean,
): CanonicalSettlementVerdictView {
  if (matchesCurrent && progress !== null && progress !== undefined) {
    if (progress.sourceState === 'stale') {
      return {
        status: 'stale',
        label: t('dag.canonical.stale'),
        badgeClass: 'bg-[var(--warning-soft)] text-[var(--warning)]',
      };
    }
    if (progress.sourceState === 'current') {
      if (progress.canonical.status === 'settled') {
        return {
          status: 'settled',
          label: t('dag.canonical.settled'),
          badgeClass: 'bg-[var(--success-soft)] text-[var(--success)]',
        };
      }
      if (progress.canonical.status === 'pending') {
        return {
          status: 'pending',
          label: t('dag.canonical.pending'),
          badgeClass: 'bg-[var(--warning-soft)] text-[var(--warning)]',
        };
      }
    }
  }
  return {
    status: 'unknown',
    label: t('dag.canonical.unknown'),
    badgeClass: 'bg-[var(--secondary)] text-[var(--muted-foreground)]',
  };
}

function extractNodeModelSubtitle(node: DagNodeView): string | null {
  for (const item of node.acceptance) {
    if (item.startsWith('모델:')) {
      const value = item.slice('모델:'.length).trim();
      if (value.length > 0) {
        return value;
      }
    }
  }
  return null;
}

function resolveStreamHeaderBadge(
  t: TFunction,
  status: EffectiveDagNodeStatus,
  isRunAborted: boolean,
  offset: number,
): { readonly className: string; readonly label: string } {
  const bytesSuffix = `0..${String(offset)}B`;
  if (status === 'verified') {
    return {
      className: 'text-[11px] text-[var(--success)] font-medium tabular-nums',
      label: t('dag.streamBadge.verified', { bytes: bytesSuffix }),
    };
  }
  if (status === 'stopped') {
    return {
      className: 'text-[11px] text-[var(--warning)] font-medium tabular-nums',
      label: t('dag.streamBadge.stopped', { bytes: bytesSuffix }),
    };
  }
  if (isRunAborted || status === 'cancelled') {
    return {
      className: 'text-[11px] text-[var(--error)] font-medium tabular-nums',
      label: t('dag.streamBadge.shutdown', { bytes: bytesSuffix }),
    };
  }
  if (status === 'failed') {
    return {
      className: 'text-[11px] text-[var(--error)] font-medium tabular-nums',
      label: t('dag.streamBadge.failed', { bytes: bytesSuffix }),
    };
  }
  return {
    className: 'text-[11px] text-[var(--link)] font-medium tabular-nums',
    label: t('dag.streamBadge.live', { bytes: bytesSuffix }),
  };
}

function emptyStreamPlaceholderText(t: TFunction, status: EffectiveDagNodeStatus): string {
  if (status === 'running') {
    return t('dag.emptyStream.running');
  }
  if (status === 'pending') {
    return t('dag.emptyStream.pending');
  }
  return t('dag.emptyStream.ended');
}

const MIN_ZOOM_PERCENT = 50;
const MAX_ZOOM_PERCENT = 175;
const ZOOM_STEP_PERCENT = 15;

const MIN_CANVAS_HEIGHT_PX = 180;
const DEFAULT_CANVAS_HEIGHT_PX = 276;
const EXPANDED_CANVAS_HEIGHT_PX = 440;
const MAX_CANVAS_HEIGHT_PX = 680;
const KEYBOARD_RESIZE_STEP_PX = 28;

function clampCanvasHeight(value: number): number {
  return Math.max(MIN_CANVAS_HEIGHT_PX, Math.min(MAX_CANVAS_HEIGHT_PX, Math.round(value)));
}

function resolveDagStreamStatusLabel(
  t: TFunction,
  isRunAborted: boolean,
  isPaused: boolean,
  fallback: string,
): string {
  if (isRunAborted) {
    return t('dag.streamStatus.aborted');
  }
  return isPaused ? t('dag.streamStatus.paused') : fallback;
}

function buildDagNodeSubagentsToggleHandler(params: {
  readonly onToggleNodeSubagents: ((nodeId: string) => void) | undefined;
  readonly onChangeAgentSlots: ((next: readonly ComposerAgentSlotSpec[]) => void) | undefined;
  readonly agentSlots: readonly ComposerAgentSlotSpec[] | undefined;
  readonly nodes: readonly DagNodeView[];
  readonly stageIndexByNodeId: ReadonlyMap<string, number>;
  readonly stageCount: number;
}): ((nodeId: string) => void) | undefined {
  if (params.onToggleNodeSubagents !== undefined) {
    return params.onToggleNodeSubagents;
  }
  if (params.onChangeAgentSlots === undefined) {
    return undefined;
  }
  const commit = params.onChangeAgentSlots;
  const currentSlots = params.agentSlots ?? [];
  return (nodeId: string) => {
    commit(
      toggleDagNodeSubagentsInSlots({
        slots: currentSlots,
        nodes: params.nodes,
        nodeId,
        stageIndexByNodeId: params.stageIndexByNodeId,
        stageCount: params.stageCount,
      }),
    );
  };
}

function DagCompletedBannerSection({
  isFlowCompleted,
  linkedDagRun,
  stageCount,
  verifiedNodes,
  totalNodes,
  elapsedFormatted,
  onOpenConversation,
}: {
  readonly isFlowCompleted: boolean;
  readonly linkedDagRun: DagRunView | null | undefined;
  readonly stageCount: number;
  readonly verifiedNodes: number;
  readonly totalNodes: number;
  readonly elapsedFormatted: string;
  readonly onOpenConversation: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!isFlowCompleted || totalNodes === 0) {
    return null;
  }
  const summary = extractCleanDagRunSummary(linkedDagRun);
  return (
    <FlowCompletionBanner
      testId="dag-flow-completed-banner"
      mode="dag"
      metricsLabel={t('dag.studio.completedMetrics', {
        stages: stageCount,
        verified: verifiedNodes,
        total: totalNodes,
        elapsed: elapsedFormatted,
      })}
      deliverableAuthor={summary?.author}
      deliverableSeq={summary?.sequence}
      deliverableSummary={summary?.summaryText}
      onOpenConversation={onOpenConversation}
    />
  );
}

/**
 * Dedicated frameless DAG Studio workspace.
 * Displays clean horizontal stage pipelines, stage-level pause/retry/shutdown controls,
 * and an expansive unified live execution stream workspace without nested box clutter.
 */
export function DagStudioCanvasView({
  dagState,
  dagHistory,
  activeDagRunId,
  selectedNodeId,
  dagProgress,
  dagProgressLoading = false,
  dagProgressError = null,
  gateError = null,
  onRefreshDagProgress,
  linkedDagRun = null,
  stream,
  agentSlots,
  onChangeAgentSlots,
  onToggleNodeSubagents,
  isPaused = false,
  onPauseDagRun,
  onRetryFromStage,
  isProjectedWaveRun: isProjectedWaveRunProp,
  isDispatchingWave,
  mutationsLocked = false,
  isConverging = false,
  isSettling = false,
  onConvergeCandidate,
  onForgeSettle,
  onSelectNode,
  onShutdownDagRun,
  onDeleteDagRun,
  approvalMode,
  onChangeApprovalMode,
  onBackToConversation,
}: DagStudioCanvasViewProps): ReactElement {
  const { t } = useTranslation();
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [panByRunId, setPanByRunId] = useState<
    Readonly<Record<string, { readonly x: number; readonly y: number }>>
  >({});
  const [dragStart, setDragStart] = useState<{
    readonly clientX: number;
    readonly clientY: number;
    readonly originX: number;
    readonly originY: number;
  } | null>(null);
  const [canvasHeightPx, setCanvasHeightPx] = useState<number>(DEFAULT_CANVAS_HEIGHT_PX);
  const [resizeDrag, setResizeDrag] = useState<{
    readonly startY: number;
    readonly startHeight: number;
  } | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [naturalStageHeight, setNaturalStageHeight] = useState<number>(156);
  const [shutdownPhaseByRunId, setShutdownPhaseByRunId] = useState<
    Readonly<Record<string, DagShutdownPhase>>
  >({});
  const inFlightShutdownIdsRef = useRef<Set<string>>(new Set());
  const isMountedRef = useRef<boolean>(true);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (resizeDrag === null) {
      return undefined;
    }
    const handleMouseMove = (event: MouseEvent): void => {
      const nextHeight = clampCanvasHeight(
        resizeDrag.startHeight + (event.clientY - resizeDrag.startY),
      );
      setCanvasHeightPx(nextHeight);
    };
    const handleMouseUp = (): void => {
      setResizeDrag(null);
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [resizeDrag]);

  useEffect(() => {
    const el = stageRef.current;
    if (el === null) {
      return undefined;
    }
    const measure = (): void => {
      if (el.offsetHeight > 0) {
        setNaturalStageHeight(el.offsetHeight);
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  });

  // Resolve current DAG run and nodes
  const activeDags = dagHistory.filter((d) => d.state === 'ACTIVE');
  const completedDags = dagHistory.filter((d) => d.state !== 'ACTIVE');

  const currentDagRun =
    dagHistory.find((d) => d.dagRunId === activeDagRunId) ??
    activeDags.at(0) ??
    completedDags.at(0) ??
    null;

  const preferLiveDagState =
    dagState.kind === 'found' &&
    (currentDagRun === null || currentDagRun.goalId === dagState.goalId);

  const activeGoalId = preferLiveDagState
    ? dagState.goalId
    : (currentDagRun?.goalId ?? (dagState.kind === 'found' ? dagState.goalId : null));

  const currentRunId =
    currentDagRun?.dagRunId ?? (activeGoalId !== null ? `dag-${activeGoalId}` : 'dag-default');

  const isProjectedWaveRun =
    Boolean(isProjectedWaveRunProp) || currentDagRun?.dagRunId.startsWith('dag-run-') === true;

  const nodes: readonly DagNodeView[] = preferLiveDagState
    ? dagState.nodes
    : currentDagRun !== null
      ? currentDagRun.nodes
      : dagState.kind === 'found'
        ? dagState.nodes
        : [];

  const edges: readonly { readonly upstream: string; readonly downstream: string }[] =
    preferLiveDagState
      ? dagState.edges
      : currentDagRun !== null
        ? currentDagRun.edges
        : dagState.kind === 'found'
          ? dagState.edges
          : [];

  const title =
    currentDagRun?.title ??
    (dagState.kind === 'found'
      ? t('dag.studio.goalTitle', { revision: dagState.dagRevision })
      : t('dag.studio.fallbackTitle'));

  const isRunAborted = !isPaused && currentDagRun?.state === 'ABORTED';
  const rawShutdownPhase = shutdownPhaseByRunId[currentRunId];
  const isShutdownRequesting = !isRunAborted && rawShutdownPhase?.kind === 'requesting';
  const shutdownErrorMessage =
    !isRunAborted && rawShutdownPhase?.kind === 'error' ? rawShutdownPhase.message : null;

  const dagProgressMatchesCurrent =
    dagProgress !== null &&
    dagProgress !== undefined &&
    (activeGoalId === null || dagProgress.goalId === activeGoalId) &&
    (dagState.kind !== 'found' ||
      dagProgress.dagRevision === null ||
      dagProgress.dagRevision === dagState.dagRevision);

  const authoritativeProgress =
    dagProgressMatchesCurrent && dagProgress.sourceState === 'current' ? dagProgress : null;

  const authoritativeNodeById = new Map<string, ForgeDashboardDagNode>();
  if (authoritativeProgress !== null) {
    for (const item of authoritativeProgress.nodes) {
      authoritativeNodeById.set(item.nodeId, item);
    }
  }

  const effectiveStatusByNodeId = new Map<string, EffectiveDagNodeStatus>();
  for (const node of nodes) {
    effectiveStatusByNodeId.set(
      node.nodeId,
      resolveEffectiveNodeStatus(
        node,
        authoritativeNodeById.get(node.nodeId),
        authoritativeProgress !== null,
        isRunAborted,
      ),
    );
  }

  const nodeStatusOf = (node: DagNodeView): EffectiveDagNodeStatus =>
    effectiveStatusByNodeId.get(node.nodeId) ??
    resolveEffectiveNodeStatus(
      node,
      authoritativeNodeById.get(node.nodeId),
      authoritativeProgress !== null,
      isRunAborted,
    );

  const canonicalVerdict = canonicalSettlementVerdict(t, dagProgress, dagProgressMatchesCurrent);

  const layers = stratifyDagNodes(nodes, edges);
  const stageIndexByNodeId = new Map<string, number>();
  layers.forEach((stageNodes, stageIdx) => {
    for (const node of stageNodes) {
      stageIndexByNodeId.set(node.nodeId, stageIdx);
    }
  });

  const verifiedNodes = nodes.filter((n) => nodeStatusOf(n) === 'verified').length;
  const stoppedNodes = nodes.filter((n) => nodeStatusOf(n) === 'stopped').length;
  const runningNodes =
    isRunAborted || isPaused ? 0 : nodes.filter((n) => nodeStatusOf(n) === 'running').length;
  const failedNodes = nodes.filter((n) => {
    const st = nodeStatusOf(n);
    return st === 'failed' || st === 'cancelled';
  }).length;

  const { isRunActive, isFlowCompleted, isAwaitingWaveResume, retryTarget, inlineRunStatus } =
    resolveDagRunExecutionState({
      isRunAborted,
      isPaused,
      isSettled: canonicalVerdict.status === 'settled',
      isProjectedWaveRun,
      isDispatchingWave,
      currentRunState: currentDagRun?.state ?? null,
      linkedDagRunState: linkedDagRun?.state,
      totalNodes: nodes.length,
      verifiedNodes,
      runningNodes,
      failedNodes,
      stoppedNodes,
      layers,
      statusOf: nodeStatusOf,
    });

  useEffect(() => {
    if (!isRunActive) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [isRunActive]);

  const startedAtMs = currentDagRun?.timestampMs;
  const endedAtMs = currentDagRun?.endedAtMs;
  const elapsedFormatted = formatElapsedDuration(startedAtMs, endedAtMs, nowMs);

  const handleTriggerShutdown = async (): Promise<void> => {
    if (isRunAborted || inFlightShutdownIdsRef.current.has(currentRunId)) {
      return;
    }
    inFlightShutdownIdsRef.current.add(currentRunId);
    setShutdownPhaseByRunId((prev) => ({
      ...prev,
      [currentRunId]: { kind: 'requesting', startedAtMs: Date.now() },
    }));
    if (onShutdownDagRun === undefined) {
      inFlightShutdownIdsRef.current.delete(currentRunId);
      setShutdownPhaseByRunId((prev) => ({
        ...prev,
        [currentRunId]: {
          kind: 'error',
          message: t('dag.studio.shutdownHandlerMissing'),
        },
      }));
      return;
    }
    try {
      await onShutdownDagRun(currentRunId);
      if (!isMountedRef.current) {
        return;
      }
      setShutdownPhaseByRunId((prev) => {
        if (prev[currentRunId] === undefined) {
          return prev;
        }
        return Object.fromEntries(
          Object.entries(prev).filter(([runId]) => runId !== currentRunId),
        );
      });
    } catch (error: unknown) {
      if (!isMountedRef.current) {
        return;
      }
      const message =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : t('dag.studio.shutdownUnconfirmed');
      setShutdownPhaseByRunId((prev) => ({
        ...prev,
        [currentRunId]: { kind: 'error', message },
      }));
    } finally {
      inFlightShutdownIdsRef.current.delete(currentRunId);
    }
  };

  const selectedNode =
    nodes.find((n) => n.nodeId === selectedNodeId) ??
    nodes.find((n) => nodeStatusOf(n) === 'running') ??
    nodes.find((n) => nodeStatusOf(n) === 'failed') ??
    nodes.find((n) => nodeStatusOf(n) === 'stopped') ??
    nodes.at(0) ??
    null;

  const nodeTitleById = new Map<string, string>(
    nodes.map((n) => [n.nodeId, `${String(n.ordinal)}. ${n.title}`]),
  );

  // Deduplicated dependency edges
  const allEdges: { readonly upstream: string; readonly downstream: string }[] = [];
  const seenEdgeKey = new Set<string>();
  for (const edge of edges) {
    const k = `${edge.upstream}->${edge.downstream}`;
    if (!seenEdgeKey.has(k)) {
      seenEdgeKey.add(k);
      allEdges.push(edge);
    }
  }
  for (const node of nodes) {
    for (const dep of node.waitingOn) {
      const k = `${dep}->${node.nodeId}`;
      if (!seenEdgeKey.has(k)) {
        seenEdgeKey.add(k);
        allEdges.push({ upstream: dep, downstream: node.nodeId });
      }
    }
  }

  const panOffset = panByRunId[currentRunId] ?? { x: 0, y: 0 };

  const handleZoomOut = (): void => {
    setZoomPercent((prev) => Math.max(MIN_ZOOM_PERCENT, prev - ZOOM_STEP_PERCENT));
  };

  const handleZoomIn = (): void => {
    setZoomPercent((prev) => Math.min(MAX_ZOOM_PERCENT, prev + ZOOM_STEP_PERCENT));
  };

  const handleZoomReset = (): void => {
    setZoomPercent(100);
    setPanByRunId((prev) => ({ ...prev, [currentRunId]: { x: 0, y: 0 } }));
  };

  const handleCanvasWheel = (event: ReactWheelEvent<HTMLDivElement>): void => {
    if (!event.ctrlKey && !event.metaKey) {
      return;
    }
    event.preventDefault();
    if (event.deltaY < 0) {
      handleZoomIn();
    } else if (event.deltaY > 0) {
      handleZoomOut();
    }
  };

  const handleCanvasMouseDown = (event: ReactMouseEvent<HTMLDivElement>): void => {
    if (event.button !== 0) {
      return;
    }
    const target = event.target;
    if (target instanceof HTMLElement && target.closest('button') !== null) {
      return;
    }
    setDragStart({
      clientX: event.clientX,
      clientY: event.clientY,
      originX: panOffset.x,
      originY: panOffset.y,
    });
  };

  const handleCanvasMouseMove = (event: ReactMouseEvent<HTMLDivElement>): void => {
    if (dragStart === null) {
      return;
    }
    setPanByRunId((prev) => ({
      ...prev,
      [currentRunId]: {
        x: dragStart.originX + (event.clientX - dragStart.clientX),
        y: dragStart.originY + (event.clientY - dragStart.clientY),
      },
    }));
  };

  const handleCanvasMouseUp = (): void => {
    setDragStart(null);
  };

  const progressRatio = nodes.length > 0 ? Math.round((verifiedNodes / nodes.length) * 100) : 0;

  // Exact unified stage-column & progression-rail geometry (zero drift across zoom scales)
  const stageCount = Math.max(1, layers.length);
  const zoomScale = zoomPercent / 100;
  const ribbonSvgWidth =
    stageCount * STAGE_COL_WIDTH_PX + Math.max(0, stageCount - 1) * STAGE_CONNECTOR_WIDTH_PX;
  const scaledStageWidth = Math.round(ribbonSvgWidth * zoomScale);
  const scaledStageMinHeight = Math.round(naturalStageHeight * zoomScale);
  const isCanvasExpanded = canvasHeightPx >= 340;

  const handleToggleCanvasExpand = (): void => {
    setCanvasHeightPx((prev) =>
      prev >= 340 ? DEFAULT_CANVAS_HEIGHT_PX : EXPANDED_CANVAS_HEIGHT_PX,
    );
  };

  const handleResizeHandleMouseDown = (event: ReactMouseEvent<HTMLDivElement>): void => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    setResizeDrag({ startY: event.clientY, startHeight: canvasHeightPx });
  };

  const handleResizeHandleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setCanvasHeightPx((prev) => clampCanvasHeight(prev + KEYBOARD_RESIZE_STEP_PX));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setCanvasHeightPx((prev) => clampCanvasHeight(prev - KEYBOARD_RESIZE_STEP_PX));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setCanvasHeightPx(MIN_CANVAS_HEIGHT_PX);
    } else if (event.key === 'End') {
      event.preventDefault();
      setCanvasHeightPx(MAX_CANVAS_HEIGHT_PX);
    }
  };

  return (
    <section
      aria-label={t('dag.studio.regionAria')}
      data-testid="dag-studio-canvas-view"
      className="flex-1 flex flex-col min-h-0 overflow-y-auto codex-scroll px-6 lg:px-8 pt-5 pb-3 bg-[var(--background)]"
    >
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="flex flex-1 min-h-0 flex-col w-full max-w-none gap-5"
      >
        {/* 1) Clean Frameless Header Bar */}
        <header className="border-b border-[var(--border)] pb-4 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                aria-label={t('dag.studio.backAria')}
                onClick={onBackToConversation}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] whitespace-nowrap shrink-0"
              >
                <ArrowLeftIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{t('dag.studio.back')}</span>
              </button>

              <span className="h-3.5 w-px bg-[var(--border)]" aria-hidden="true" />

              <h2 className="text-base font-semibold tracking-tight text-[var(--foreground)] truncate">
                {title}
              </h2>

              <span
                data-testid="dag-overall-verdict-pill"
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap shrink-0 ${inlineRunStatus.badgeClass}`}
              >
                {t(inlineRunStatus.labelKey)}
              </span>

              {nodes.length > 0 ? (
                <span
                  data-testid="dag-canonical-settlement-badge"
                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0 ${canonicalVerdict.badgeClass}`}
                >
                  {canonicalVerdict.label}
                </span>
              ) : null}
            </div>

            {nodes.length > 0 ? (
              <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--muted-foreground)] tabular-nums">
                <span data-testid="dag-card-verified-nodes">
                  {t('dag.studio.stagesDone', { done: verifiedNodes, total: nodes.length })}
                </span>
                <span aria-hidden="true">·</span>
                <span
                  data-testid="dag-elapsed-time-badge"
                  className="inline-flex items-center gap-1.5"
                >
                  <ClockElapsedIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {t(
                      isShutdownRequesting
                        ? 'dag.studio.elapsedShutdownRequesting'
                        : isPaused
                          ? 'dag.studio.elapsedPaused'
                          : isRunActive
                            ? 'dag.studio.elapsedRunning'
                            : isRunAborted
                              ? 'dag.studio.elapsedAborted'
                              : isFlowCompleted
                                ? 'dag.studio.elapsedCompleted'
                                : 'dag.studio.elapsed',
                      { elapsed: elapsedFormatted },
                    )}
                  </span>
                </span>
                <div className="hidden sm:flex items-center gap-2 ml-1">
                  <div className="h-1.5 w-24 rounded-full bg-[var(--secondary)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--success)] transition-all duration-200"
                      style={{ width: `${String(progressRatio)}%` }}
                    />
                  </div>
                  <span className="text-[11px]">{progressRatio}%</span>
                </div>
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <ApprovalModePill
              approvalMode={approvalMode}
              onChangeApprovalMode={onChangeApprovalMode}
              disabled={mutationsLocked}
              testId="dag-studio-approval-mode-button"
              modalTestIdPrefix="dag-studio-full-access"
            />
            {onRefreshDagProgress !== undefined ? (
              <button
                type="button"
                data-testid="dag-progress-refresh-button"
                disabled={dagProgressLoading}
                onClick={onRefreshDagProgress}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-45"
              >
                <RefreshIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{t(dagProgressLoading ? 'dag.studio.progressLoading' : 'common.refresh')}</span>
              </button>
            ) : null}

            {/* Forge Lease 2-step Converge / Settle inline actions ONLY for non-projected Forge DAGs */}
            {!isProjectedWaveRun &&
            nodes.length > 0 &&
            (onConvergeCandidate !== undefined || onForgeSettle !== undefined) ? (
              <div className="inline-flex items-center gap-1.5">
                {onConvergeCandidate !== undefined ? (
                  <button
                    type="button"
                    disabled={mutationsLocked || isConverging || isSettling}
                    onClick={() => {
                      void onConvergeCandidate();
                    }}
                    className={`${TW_BTN_SECONDARY} cursor-pointer`}
                  >
                    <span>{t(isConverging ? 'dag.studio.converging' : 'dag.studio.converge')}</span>
                  </button>
                ) : null}
                {onForgeSettle !== undefined ? (
                  <button
                    type="button"
                    disabled={mutationsLocked || isSettling}
                    onClick={() => {
                      void onForgeSettle();
                    }}
                    className={`${TW_BTN_PRIMARY} cursor-pointer`}
                  >
                    <span>{t(isSettling ? 'dag.studio.settling' : 'dag.studio.settle')}</span>
                  </button>
                ) : null}
              </div>
            ) : null}

            {onRetryFromStage !== undefined && retryTarget !== null ? (
              <button
                type="button"
                data-testid="dag-retry-from-stage-button"
                onClick={() => {
                  void onRetryFromStage(retryTarget.waveIndex, retryTarget.nodeId);
                }}
                className={`${TW_BTN_PRIMARY} cursor-pointer px-3.5 py-1.5`}
              >
                <PlayIcon className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {t(
                    isPaused || isAwaitingWaveResume
                      ? 'dag.studio.resumeFromStage'
                      : 'dag.studio.restartFromFailedStage',
                    { stage: retryTarget.waveIndex + 1 },
                  )}
                </span>
              </button>
            ) : null}

            {isRunActive && onPauseDagRun !== undefined ? (
              <button
                type="button"
                data-testid="dag-pause-button"
                onClick={() => {
                  void onPauseDagRun();
                }}
                className={`${TW_BTN_SECONDARY} cursor-pointer`}
              >
                <PauseIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{t('dag.studio.pause')}</span>
              </button>
            ) : null}

            {isShutdownRequesting ? (
              <span
                data-testid="dag-shutdown-pending-badge"
                aria-live="polite"
                className="inline-flex items-center gap-1 rounded-full bg-[var(--warning-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--warning)]"
              >
                <StopSquareIcon className="w-3 h-3 shrink-0" />
                <span>{t('dag.studio.shutdownRequesting')}</span>
              </span>
            ) : null}

            {(isRunActive || isPaused || isAwaitingWaveResume) &&
            !isRunAborted &&
            onShutdownDagRun !== undefined ? (
              <button
                type="button"
                data-testid="dag-shutdown-button"
                disabled={isShutdownRequesting}
                onClick={() => {
                  void handleTriggerShutdown();
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--error-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--error)] transition-opacity duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap shrink-0"
              >
                <StopSquareIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{t(isShutdownRequesting ? 'dag.studio.shutdownRequestingProgress' : 'dag.studio.shutdownAll')}</span>
              </button>
            ) : isRunAborted ? (
              <span
                data-testid="dag-shutdown-status-badge"
                className="inline-flex items-center gap-1 rounded-full bg-[var(--error-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--error)]"
              >
                <StopSquareIcon className="w-3 h-3 shrink-0" />
                <span>{t('dag.studio.shutdownDone')}</span>
              </span>
            ) : null}

            {(currentDagRun !== null || dagState.kind === 'found') &&
            onDeleteDagRun !== undefined ? (
              <button
                type="button"
                data-testid="dag-delete-run-button"
                aria-label={t('dag.studio.deleteRunAria')}
                title={t('dag.studio.deleteRunAria')}
                onClick={() => {
                  onDeleteDagRun(
                    currentDagRun?.dagRunId ??
                      (dagState.kind === 'found' ? dagState.goalId : currentRunId),
                  );
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--error-soft)] hover:text-[var(--error)] whitespace-nowrap shrink-0"
              >
                <TrashIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{t('dag.studio.delete')}</span>
              </button>
            ) : null}
          </div>
        </header>

        {shutdownErrorMessage !== null ? (
          <div
            data-testid="dag-shutdown-error-banner"
            role="alert"
            className="flex items-center gap-2 border-l border-[var(--error)] pl-3 py-1 text-xs text-[var(--error)]"
          >
            <AlertIcon className="w-3.5 h-3.5 shrink-0" />
            <span>{shutdownErrorMessage}</span>
          </div>
        ) : null}

        {gateError !== null && gateError.trim().length > 0 ? (
          <div
            data-testid="dag-gate-error-banner"
            role="alert"
            className="flex items-center gap-2 border-l border-[var(--error)] pl-3 py-1 text-xs text-[var(--error)]"
          >
            <AlertIcon className="w-3.5 h-3.5 shrink-0" />
            <span>{gateError}</span>
          </div>
        ) : null}

        {dagProgressError !== null ? (
          <div
            data-testid="dag-progress-error-banner"
            role="alert"
            className="flex items-center gap-2 border-l border-[var(--warning)] pl-3 py-1 text-xs text-[var(--warning)]"
          >
            <AlertIcon className="w-3.5 h-3.5 shrink-0" />
            <span>{t('dag.studio.progressError', { error: dagProgressError })}</span>
          </div>
        ) : null}

        <DagCompletedBannerSection
          isFlowCompleted={isFlowCompleted}
          linkedDagRun={linkedDagRun}
          stageCount={layers.length}
          verifiedNodes={verifiedNodes}
          totalNodes={nodes.length}
          elapsedFormatted={elapsedFormatted}
          onOpenConversation={onBackToConversation}
        />

        <DagRunAcceptanceLedger run={linkedDagRun} />

        {/* Empty State (No DAG run selected yet): clean prompt without duplicate configurator */}
        {nodes.length === 0 ? (
          <div className="py-6">
            <div className="rounded-2xl bg-[var(--sidebar)]/50 px-6 py-10 text-center space-y-2.5">
              <AlertIcon className="w-4 h-4 mx-auto text-[var(--muted-foreground)]" />
              <div className="text-sm font-semibold text-[var(--foreground)]">{t('dag.studio.emptyTitle')}</div>
              <p className="text-xs text-[var(--muted-foreground)] max-w-lg mx-auto leading-relaxed">
                {t('dag.studio.emptyBody')}
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={onBackToConversation}
                  className={`${TW_BTN_SECONDARY} cursor-pointer`}
                >
                  <ArrowLeftIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('dag.studio.emptyAction')}</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* 2) Vertically Resizable & Unified-Zoom Horizontal Pipeline Canvas */}
            <div
              data-testid="dag-pipeline-canvas-box"
              className="rounded-2xl border border-[var(--border)] bg-[var(--sidebar)]/55 px-4 pt-3 pb-1.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)]/65 pb-2.5 px-1">
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--muted-foreground)]">
                  <span className="font-semibold text-[var(--foreground)]">
                    {t('dag.studio.pipelineSummary', { stages: layers.length, edges: allEdges.length })}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[var(--success)]" aria-hidden="true" />
                    <span>{t('dag.studio.legendVerified')}</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[var(--link)]" aria-hidden="true" />
                    <span>{t('dag.studio.legendRunning')}</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[var(--warning)]" aria-hidden="true" />
                    <span>{t('dag.studio.legendStopped')}</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[var(--error)]" aria-hidden="true" />
                    <span>{t('dag.studio.legendFailed')}</span>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="dag-canvas-expand-toggle"
                    aria-pressed={isCanvasExpanded}
                    onClick={handleToggleCanvasExpand}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[var(--background)]/80 px-2.5 py-1 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors duration-150 hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
                  >
                    <VerticalExpandIcon className="w-3 h-3 shrink-0" />
                    <span>{t(isCanvasExpanded ? 'dag.studio.canvasDefaultHeight' : 'dag.studio.canvasExpand')}</span>
                  </button>

                  <div
                    data-testid="dag-zoom-controls"
                    className="inline-flex items-center gap-0.5 rounded-full bg-[var(--background)]/80 px-1 py-0.5 font-mono text-[11px]"
                  >
                    <button
                      type="button"
                      data-testid="dag-zoom-out-button"
                      aria-label={t('dag.studio.zoomOutAria')}
                      disabled={zoomPercent <= MIN_ZOOM_PERCENT}
                      onClick={handleZoomOut}
                      className="cursor-pointer rounded-full px-2 py-0.5 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-35"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      data-testid="dag-zoom-reset-button"
                      aria-label={t('dag.studio.zoomResetAria')}
                      onClick={handleZoomReset}
                      className="cursor-pointer rounded-full px-2 py-0.5 font-semibold text-[var(--foreground)] hover:bg-[var(--secondary)] tabular-nums"
                    >
                      {zoomPercent}%
                    </button>
                    <button
                      type="button"
                      data-testid="dag-zoom-in-button"
                      aria-label={t('dag.studio.zoomInAria')}
                      disabled={zoomPercent >= MAX_ZOOM_PERCENT}
                      onClick={handleZoomIn}
                      className="cursor-pointer rounded-full px-2 py-0.5 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-35"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <div
                data-testid="dag-zoom-viewport"
                data-canvas-height={String(canvasHeightPx)}
                style={{ height: `${String(canvasHeightPx)}px` }}
                onWheel={handleCanvasWheel}
                onMouseDown={handleCanvasMouseDown}
                onMouseMove={handleCanvasMouseMove}
                onMouseUp={handleCanvasMouseUp}
                onMouseLeave={handleCanvasMouseUp}
                className="dag-blueprint-viewport rounded-xl overflow-auto codex-scroll cursor-grab active:cursor-grabbing"
              >
                <div
                  data-testid="dag-zoom-center-track"
                  className="flex min-h-full min-w-full px-3 py-3"
                >
                  <div
                    data-testid="dag-zoom-stage-sizer"
                    style={{
                      width: `${String(scaledStageWidth)}px`,
                      minHeight: `${String(scaledStageMinHeight)}px`,
                    }}
                    className="m-auto shrink-0"
                  >
                    <div
                      ref={stageRef}
                      data-testid="dag-canvas-stage"
                      data-zoom-percent={String(zoomPercent)}
                      data-node-scale={zoomScale.toFixed(2)}
                      style={{
                        width: `${String(ribbonSvgWidth)}px`,
                        transform: `translate(${String(panOffset.x)}px, ${String(panOffset.y)}px) scale(${String(zoomScale)})`,
                        transformOrigin: 'top left',
                        transition: dragStart === null ? 'transform 120ms ease-out' : 'none',
                      }}
                    >
                      <DagStudioStageGraph
                        layers={layers}
                        edges={allEdges}
                        selectedNodeId={selectedNode?.nodeId ?? null}
                        zoomPercent={zoomPercent}
                        isPaused={isPaused}
                        isRunAborted={isRunAborted}
                        isLiveActive={isRunActive}
                        mutationsLocked={mutationsLocked}
                        isDispatchingWave={isDispatchingWave}
                        resolveVerdict={(n) => humanNodeVerdict(t, nodeStatusOf(n))}
                        extractModelSubtitle={extractNodeModelSubtitle}
                        resolveSubagentState={(node, stageIdx, stageCount) =>
                          resolveDagNodeSubagentInfo({
                            node,
                            stageIdx,
                            stageCount,
                            slots: agentSlots,
                          })
                        }
                        onToggleNodeSubagents={buildDagNodeSubagentsToggleHandler({
                          onToggleNodeSubagents,
                          onChangeAgentSlots,
                          agentSlots,
                          nodes,
                          stageIndexByNodeId,
                          stageCount: layers.length,
                        })}
                        subagentToggleDisabled={mutationsLocked}
                        onSelectNode={onSelectNode}
                        onRetryFromStage={onRetryFromStage}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Vertical Drag-Resize Handle */}
              <div
                data-testid="dag-canvas-resize-handle"
                role="separator"
                aria-orientation="horizontal"
                aria-label={t('dag.studio.resizeAria')}
                aria-valuenow={canvasHeightPx}
                aria-valuemin={MIN_CANVAS_HEIGHT_PX}
                aria-valuemax={MAX_CANVAS_HEIGHT_PX}
                tabIndex={0}
                title={t('dag.studio.resizeTitle')}
                onMouseDown={handleResizeHandleMouseDown}
                onKeyDown={handleResizeHandleKeyDown}
                onDoubleClick={() => {
                  setCanvasHeightPx(DEFAULT_CANVAS_HEIGHT_PX);
                }}
                className="group flex h-4 w-full cursor-ns-resize items-center justify-center rounded-lg focus:outline-none"
              >
                <span
                  className={`h-1 w-10 rounded-full transition-colors duration-150 ${
                    resizeDrag !== null
                      ? 'bg-[var(--foreground)]'
                      : 'bg-[var(--border)] group-hover:bg-[var(--muted-foreground)]'
                  }`}
                />
              </div>
            </div>

            {/* 3) Generous Unified Node Execution Workspace */}
            {selectedNode !== null ? (
              <DagNodeExecutionWorkspace
                nodes={nodes}
                selectedNode={selectedNode}
                stageIndexByNodeId={stageIndexByNodeId}
                stageCount={layers.length}
                nodeTitleById={nodeTitleById}
                stream={stream}
                linkedDagRun={linkedDagRun}
                agentSlots={agentSlots}
                approvalMode={approvalMode}
                isPaused={isPaused}
                isRunAborted={isRunAborted}
                isLiveActive={isRunActive}
                isDispatchingWave={isDispatchingWave}
                mutationsLocked={mutationsLocked}
                nodeStatusOf={nodeStatusOf}
                humanNodeVerdict={(status) => humanNodeVerdict(t, status)}
                extractNodeModelSubtitle={extractNodeModelSubtitle}
                resolveStreamHeaderBadge={(status, aborted, offset) =>
                  resolveStreamHeaderBadge(t, status, aborted, offset)
                }
                emptyStreamPlaceholderText={(status) => emptyStreamPlaceholderText(t, status)}
                resolveDagStreamStatusLabel={(aborted, paused, fallback) => resolveDagStreamStatusLabel(t, aborted, paused, fallback)}
                toggleSelectedNodeSubagents={buildDagNodeSubagentsToggleHandler({
                  onToggleNodeSubagents,
                  onChangeAgentSlots,
                  agentSlots,
                  nodes,
                  stageIndexByNodeId,
                  stageCount: layers.length,
                })}
                onSelectNode={onSelectNode}
                onRetryFromStage={onRetryFromStage}
              />
            ) : null}
          </>
        )}
      </motion.div>
    </section>
  );
}
