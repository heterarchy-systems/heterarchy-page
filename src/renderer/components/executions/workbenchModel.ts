import type {
  ConsoleDagRunConvergenceResponse,
  ConvergenceRoundRecord,
  DagBlueprintDraftItem,
  DagRun,
  DagRunEvent,
  DagRunInspection,
  EdgeDispatchedPromptReceipt,
  SettlementQualityReason,
} from '../../api/types';
import { mapDagRunEvent } from '../../app/dagRunViewMappers';
import type { DagRunEventView, DagRunVerdictView, DagRunView } from '../types/uiModels';
import { buildBlueprintStudioPreview, type ExecutionsStudioData } from './executionsModel';
import {
  buildNodesFromDagViews,
  buildNodesFromMemberViews,
  buildStageColumns,
  type BaseWorkbenchNode,
} from './workbenchNodeBuilder';
import { buildWorkbenchConnections, type NodeLookupEntry } from './workbenchPromptBuilder';
import type { WorkbenchModel, WorkbenchNodeModel, WorkbenchRunLevelAlert } from './workbenchTypes';

export { formatDurationCompact, shortDigest } from './workbenchNodeBuilder';

export function shouldRenderEscalationBanner(
  model: Pick<WorkbenchModel, 'isBlueprint' | 'state' | 'activeEscalation' | 'runLevelAlerts'>,
): boolean {
  if (model.isBlueprint) {
    return false;
  }
  return (
    model.state === 'HUMAN_REVIEW' ||
    model.activeEscalation !== null ||
    model.runLevelAlerts.length > 0
  );
}

function resolveBaseNodesForRun(params: {
  readonly run: DagRun;
  readonly linked: DagRunView | null;
  readonly inspection: DagRunInspection | null;
  readonly studioData: ExecutionsStudioData;
  readonly verdicts: readonly DagRunVerdictView[];
  readonly rawEvents: readonly DagRunEvent[];
  readonly viewEvents: readonly DagRunEventView[];
}): readonly BaseWorkbenchNode[] {
  const { run, linked, inspection, studioData, verdicts, rawEvents, viewEvents } = params;
  if (linked !== null && linked.members.length > 0) {
    return buildNodesFromMemberViews({
      run,
      members: linked.members,
      inspectedMembers: inspection?.members ?? [],
      verdicts,
      rawEvents,
      viewEvents,
    });
  }
  if (studioData.dagState.kind === 'found') {
    return buildNodesFromDagViews({
      runState: run.state,
      dagNodes: studioData.dagState.nodes,
      rawEvents,
      viewEvents,
      isBlueprint: false,
    });
  }
  return [];
}

function pickList<T>(primary: readonly T[] | undefined, fallback: readonly T[] | undefined): readonly T[] {
  return primary !== undefined && primary.length > 0 ? primary : (fallback ?? []);
}

function resolveReceiptsAndRounds(
  convergenceProjection: ConsoleDagRunConvergenceResponse | null,
  linked: DagRunView | null,
): {
  readonly receipts: readonly EdgeDispatchedPromptReceipt[];
  readonly rounds: readonly ConvergenceRoundRecord[];
  readonly loopSpec: ConsoleDagRunConvergenceResponse['convergenceLoop'];
} {
  return {
    receipts: pickList(convergenceProjection?.promptReceipts, linked?.promptReceipts),
    rounds: pickList(convergenceProjection?.rounds, linked?.convergenceRounds),
    loopSpec: convergenceProjection?.convergenceLoop ?? linked?.convergenceLoop ?? null,
  };
}

function buildLookupEntries(
  baseNodes: readonly BaseWorkbenchNode[],
  verdicts: readonly DagRunVerdictView[],
): readonly NodeLookupEntry[] {
  return baseNodes.map((n) => ({
    nodeId: n.nodeId,
    memberId: n.memberId,
    handle: n.handle,
    roleBucket: n.roleBucket,
    verdict:
      n.memberId !== null
        ? (verdicts.filter((v) => v.verifierMemberId === n.memberId).at(-1) ?? null)
        : null,
  }));
}

function isRunEscalated(
  state: DagRun['state'],
  rounds: readonly ConvergenceRoundRecord[],
  activeEscalation: DagRunInspection['activeEscalation'] | undefined,
): boolean {
  if (state === 'HUMAN_REVIEW' || (activeEscalation !== undefined && activeEscalation !== null)) {
    return true;
  }
  return rounds.some((r) => r.circuitTrippedKind !== null && r.circuitTrippedKind !== 'NONE');
}

export function collectRunLevelHoldAlerts(
  events: readonly DagRunEventView[],
): readonly WorkbenchRunLevelAlert[] {
  return events
    .filter(
      (ev) =>
        ev.authorKind === 'SYSTEM' &&
        ev.body.trimStart().toLowerCase().startsWith('[hold]'),
    )
    .map((ev) => ({
      seq: ev.seq,
      body: ev.body.trim(),
    }));
}

const DEGRADED_REASON_LABEL_KEYS = {
  REVIEW_INCOMPLETE: 'dag.workbench.settlementQualityReviewIncomplete',
  REVIEW_REJECTION_ACCEPTED_BY_CEO: 'dag.workbench.settlementQualityRejectionAcceptedByCeo',
} as const satisfies Record<SettlementQualityReason, `dag.workbench.${string}`>;

/** Translation key for a run's quality badge; `null` when the run shows no badge. */
export function settlementQualityLabelKey(
  quality: WorkbenchModel['settlementQuality'],
  reason: WorkbenchModel['settlementQualityReason'],
) {
  if (quality === 'INDETERMINATE') {
    return 'dag.workbench.settlementQualityIndeterminate';
  }
  if (quality === 'DEGRADED_PARTIAL_ROSTER') {
    return reason === null
      ? 'dag.workbench.settlementQualityDegraded'
      : DEGRADED_REASON_LABEL_KEYS[reason];
  }
  return null;
}

function resolveSettlement(
  inspection: DagRunInspection | null,
  linked: DagRunView | null,
): Pick<WorkbenchModel, 'settlementMode' | 'settlementQuality' | 'settlementQualityReason'> {
  const settlementQuality = inspection?.settlementQuality ?? null;
  // A reason explains the quality it arrived with, so both come from the same source.
  const qualitySource = settlementQuality !== null ? inspection : linked;
  return {
    settlementMode: inspection?.settlementMode ?? linked?.settlementMode ?? null,
    settlementQuality: qualitySource?.settlementQuality ?? null,
    settlementQualityReason: qualitySource?.settlementQualityReason ?? null,
  };
}

function computeRunDuration(run: DagRun): number | null {
  return run.updatedAtMs > run.createdAtMs ? run.updatedAtMs - run.createdAtMs : null;
}

function resolveViewEvents(rawEvents: readonly DagRunEvent[], linked: DagRunView | null): readonly DagRunEventView[] {
  return rawEvents.length > 0 ? rawEvents.map(mapDagRunEvent) : (linked?.events ?? []);
}

export function buildRunWorkbenchModel(params: {
  readonly run: DagRun;
  readonly rawEvents: readonly DagRunEvent[];
  readonly inspection: DagRunInspection | null;
  readonly studioData: ExecutionsStudioData;
  readonly convergenceProjection: ConsoleDagRunConvergenceResponse | null;
}): WorkbenchModel {
  const { run, rawEvents, inspection, studioData, convergenceProjection } = params;
  const linked = studioData.linkedDagRun;
  const effectiveRun = inspection?.run ?? run;
  const viewEvents = resolveViewEvents(rawEvents, linked);
  const verdicts = linked?.verdicts ?? [];
  const baseNodes = resolveBaseNodesForRun({ run: effectiveRun, linked, inspection, studioData, verdicts, rawEvents, viewEvents });

  const { receipts, rounds, loopSpec } = resolveReceiptsAndRounds(convergenceProjection, linked);
  const structuralEdges = studioData.dagState.kind === 'found' ? studioData.dagState.edges : [];
  const connections = buildWorkbenchConnections({
    nodes: buildLookupEntries(baseNodes, verdicts),
    receipts,
    events: viewEvents,
    structuralEdges,
    runState: effectiveRun.state,
    convergedTreeHex: effectiveRun.convergedTreeBlake3Hex,
  });

  const nodes: WorkbenchNodeModel[] = baseNodes.map((node) => ({
    ...node,
    receivedPrompts: connections.receivedByNode.get(node.nodeId) ?? [],
    outgoingHandoffs: connections.outgoingByNode.get(node.nodeId) ?? [],
  }));
  const hasLoopChrome = loopSpec !== null || rounds.length > 0 || connections.hasFeedbackEdge;
  const activeEscalation = inspection?.activeEscalation ?? linked?.activeEscalation ?? null;
  const runLevelAlerts = collectRunLevelHoldAlerts(viewEvents);

  return {
    isBlueprint: false,
    runId: effectiveRun.dagRunId,
    title: effectiveRun.title,
    state: effectiveRun.state,
    completedCount: nodes.filter((n) => n.completed).length,
    totalNodes: nodes.length,
    totalTurnsUsed: effectiveRun.totalTurnsUsed,
    maxTotalTurns: effectiveRun.maxTotalTurns,
    durationMs: computeRunDuration(effectiveRun),
    baselineCommitOid: effectiveRun.baselineCommitOid,
    baselineTreeBlake3Hex: effectiveRun.baselineTreeBlake3Hex,
    convergedCommitOid: effectiveRun.convergedCommitOid,
    convergedTreeBlake3Hex: effectiveRun.convergedTreeBlake3Hex,
    createdAtMs: effectiveRun.createdAtMs,
    updatedAtMs: effectiveRun.updatedAtMs,
    hasLoopChrome,
    loopSpec,
    rounds,
    isEscalated: isRunEscalated(effectiveRun.state, rounds, activeEscalation),
    activeEscalation,
    ...resolveSettlement(inspection, linked),
    runLevelAlerts,
    stages: buildStageColumns(nodes, effectiveRun.requiredVerifierQuorum),
    nodes,
    edges: connections.edges,
  };
}

export function buildBlueprintWorkbenchModel(
  draft: DagBlueprintDraftItem,
  workspaceId: DagRun['workspaceId'],
): WorkbenchModel {
  const preview = buildBlueprintStudioPreview(draft, workspaceId);
  const dagNodes = preview.dagState.kind === 'found' ? preview.dagState.nodes : [];
  const dagEdges = preview.dagState.kind === 'found' ? preview.dagState.edges : [];
  const baseNodes = buildNodesFromDagViews({
    runState: 'ACTIVE',
    dagNodes,
    rawEvents: [],
    viewEvents: [],
    isBlueprint: true,
  });
  const nodes: WorkbenchNodeModel[] = baseNodes.map((n) => ({
    ...n,
    receivedPrompts: [],
    outgoingHandoffs: [],
  }));
  const edges = dagEdges.map((edge, idx) => ({
    id: `bp-edge-${String(idx)}`,
    seq: null,
    fromNodeId: edge.upstream,
    toNodeId: edge.downstream,
    kind: 'handoff' as const,
    roundOrdinal: 1,
    attemptOrdinal: 1,
    receipt: null,
  }));
  const loopSpec = preview.convergenceProjection?.convergenceLoop ?? null;
  const rounds = preview.convergenceProjection?.rounds ?? [];

  return {
    isBlueprint: true,
    runId: draft.id,
    title: draft.title,
    state: 'ACTIVE',
    completedCount: 0,
    totalNodes: nodes.length,
    totalTurnsUsed: 0,
    maxTotalTurns: 0,
    durationMs: null,
    baselineCommitOid: null,
    baselineTreeBlake3Hex: null,
    convergedCommitOid: null,
    convergedTreeBlake3Hex: null,
    createdAtMs: draft.generatedAtMs,
    updatedAtMs: draft.generatedAtMs,
    hasLoopChrome: loopSpec !== null || rounds.length > 0,
    loopSpec,
    rounds,
    isEscalated: false,
    activeEscalation: null,
    settlementMode: null,
    settlementQuality: null,
    settlementQualityReason: null,
    runLevelAlerts: [],
    stages: buildStageColumns(nodes, 1),
    nodes,
    edges,
  };
}
