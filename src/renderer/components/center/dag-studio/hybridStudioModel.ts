import type {
  CliExecutionUsageReceipt,
  ConsoleDagRunConvergenceResponse,
  ConvergenceLoopSpec,
  ConvergenceRoundRecord,
  EdgeDispatchedPromptReceipt,
} from '../../../api/types';
import type { DagNodeView, DagRunEventView, DagRunView } from '../../types/uiModels';
import type { EffectiveDagNodeStatus } from '../DagStudioStageGraph';
import { extractRosterNameFromNodeTitle } from '../dagNodeSubagentSlots';
import { normalizeWaveRoleKind, type WaveRoleKind } from '../waveDagProjection';

export type HybridMacroZoneKind = 'pre' | 'loop-left' | 'loop-right' | 'post';

export interface HybridEdgeConnection {
  readonly id: string;
  readonly upstreamId: string;
  readonly downstreamId: string;
  readonly kind: 'handoff' | 'feedback';
  readonly eventSeq: number | null;
  readonly roundOrdinal: number | null;
  readonly attemptOrdinal: number | null;
  readonly receipt: EdgeDispatchedPromptReceipt | null;
  readonly fallbackSummary: string | null;
  readonly fallbackPromptText: string | null;
}

export interface HybridStudioModel {
  readonly hasHybridLoop: boolean;
  readonly loopSpec: ConvergenceLoopSpec | null;
  readonly rounds: readonly ConvergenceRoundRecord[];
  readonly activeRound: ConvergenceRoundRecord | null;
  readonly isEscalated: boolean;
  readonly nodeRoleById: ReadonlyMap<string, WaveRoleKind>;
  readonly usageByNodeId: ReadonlyMap<string, CliExecutionUsageReceipt>;
  readonly preNodes: readonly DagNodeView[];
  readonly loopLeftNodes: readonly DagNodeView[];
  readonly loopRightNodes: readonly DagNodeView[];
  readonly postNodes: readonly DagNodeView[];
  readonly edges: readonly HybridEdgeConnection[];
}

export interface LineDiffEntry {
  readonly kind: 'same' | 'added' | 'removed';
  readonly text: string;
}

const PREFIX_ROLE_HINTS: readonly (readonly [string, WaveRoleKind])[] = [
  ['researcher', 'RESEARCHER'],
  ['coordinator', 'COORDINATOR'],
  ['reviewer', 'REVIEWER'],
  ['verifier', 'VERIFIER'],
  ['synthesizer', 'SYNTHESIZER'],
  ['worker', 'WORKER'],
];

export function resolveDagNodeRoleKind(
  node: DagNodeView,
  linkedDagRun: DagRunView | null | undefined,
): WaveRoleKind {
  if (node.roleKind !== undefined) {
    return normalizeWaveRoleKind(node.roleKind);
  }
  const handle = extractRosterNameFromNodeTitle(node.title);
  const member =
    linkedDagRun?.members.find((m) => m.memberId === node.nodeId) ??
    (handle !== null
      ? linkedDagRun?.members.find((m) => m.rosterName.toLowerCase() === handle)
      : undefined);
  if (member !== undefined) {
    return normalizeWaveRoleKind(member.roleKind);
  }
  for (const [prefix, role] of PREFIX_ROLE_HINTS) {
    if (handle?.startsWith(prefix) === true) {
      return role;
    }
  }
  if (node.title.includes('감사')) {
    return 'REVIEWER';
  }
  if (node.title.includes('탐색') || node.title.includes('조사')) {
    return 'RESEARCHER';
  }
  if (node.title.includes('통합') || node.title.includes('종합')) {
    return 'SYNTHESIZER';
  }
  if (node.title.includes('검증')) {
    return 'VERIFIER';
  }
  if (node.title.includes('설계') || node.title.includes('조율')) {
    return 'COORDINATOR';
  }
  return 'WORKER';
}

export function resolveMacroZoneForRole(role: WaveRoleKind): HybridMacroZoneKind {
  if (role === 'RESEARCHER' || role === 'COORDINATOR') {
    return 'pre';
  }
  if (role === 'REVIEWER' || role === 'VERIFIER') {
    return 'loop-right';
  }
  if (role === 'SYNTHESIZER') {
    return 'post';
  }
  return 'loop-left';
}

function findMatchingNodeId(
  rawIdentifier: string,
  nodes: readonly DagNodeView[],
  linkedDagRun: DagRunView | null | undefined,
): string | null {
  const normalized = rawIdentifier.trim().toLowerCase().replace(/^@/, '');
  for (const node of nodes) {
    if (node.nodeId.toLowerCase() === normalized) {
      return node.nodeId;
    }
    const handle = extractRosterNameFromNodeTitle(node.title);
    if (handle !== null && handle === normalized) {
      return node.nodeId;
    }
  }
  const member = linkedDagRun?.members.find(
    (m) => m.memberId.toLowerCase() === normalized || m.rosterName.toLowerCase() === normalized,
  );
  if (member !== undefined) {
    return nodes.find((n) => n.nodeId === member.memberId)?.nodeId ?? null;
  }
  return null;
}

function isFeedbackEdgeKind(
  nodeRoleById: ReadonlyMap<string, WaveRoleKind>,
  upstreamId: string,
  downstreamId: string,
): 'handoff' | 'feedback' {
  const upRole = nodeRoleById.get(upstreamId);
  const downRole = nodeRoleById.get(downstreamId);
  return (upRole === 'REVIEWER' || upRole === 'VERIFIER') && downRole === 'WORKER'
    ? 'feedback'
    : 'handoff';
}

function appendUnmatchedEventFeedbackEdges(params: {
  readonly events: readonly DagRunEventView[];
  readonly nodes: readonly DagNodeView[];
  readonly linkedDagRun: DagRunView | null | undefined;
  readonly nodeRoleById: ReadonlyMap<string, WaveRoleKind>;
  readonly coveredPairs: Set<string>;
  readonly results: HybridEdgeConnection[];
}): void {
  for (const evt of params.events) {
    const upstreamId = findMatchingNodeId(evt.authorName, params.nodes, params.linkedDagRun);
    if (upstreamId === null) continue;
    for (const recipient of evt.recipients) {
      const downstreamId = findMatchingNodeId(recipient, params.nodes, params.linkedDagRun);
      if (downstreamId === null || downstreamId === upstreamId) continue;
      const pairKey = `${upstreamId}->${downstreamId}`;
      if (params.coveredPairs.has(pairKey)) continue;
      params.coveredPairs.add(pairKey);
      params.results.push({
        id: `${pairKey}-${String(evt.seq)}`,
        upstreamId,
        downstreamId,
        kind: isFeedbackEdgeKind(params.nodeRoleById, upstreamId, downstreamId),
        eventSeq: evt.seq,
        roundOrdinal: null,
        attemptOrdinal: null,
        receipt: null,
        fallbackSummary: evt.body,
        fallbackPromptText: evt.body,
      });
    }
  }
}

function buildFallbackBoardEdges(
  nodes: readonly DagNodeView[],
  edges: readonly { readonly upstream: string; readonly downstream: string }[],
  linkedDagRun: DagRunView | null | undefined,
  nodeRoleById: ReadonlyMap<string, WaveRoleKind>,
): readonly HybridEdgeConnection[] {
  const events = linkedDagRun?.events ?? [];
  const results: HybridEdgeConnection[] = [];
  const coveredPairs = new Set<string>();

  for (const edge of edges) {
    coveredPairs.add(`${edge.upstream}->${edge.downstream}`);
    const upNode = nodes.find((n) => n.nodeId === edge.upstream);
    const downNode = nodes.find((n) => n.nodeId === edge.downstream);
    const upHandle = upNode !== undefined ? extractRosterNameFromNodeTitle(upNode.title) : null;
    const downHandle =
      downNode !== undefined ? extractRosterNameFromNodeTitle(downNode.title) : null;
    const matchedEvt =
      upHandle !== null && downHandle !== null
        ? events
            .filter(
              (evt) =>
                evt.authorName.toLowerCase() === upHandle &&
                evt.recipients.some((r) => r.toLowerCase() === downHandle),
            )
            .at(-1)
        : undefined;
    results.push({
      id: `${edge.upstream}->${edge.downstream}${matchedEvt !== undefined ? `-${String(matchedEvt.seq)}` : ''}`,
      upstreamId: edge.upstream,
      downstreamId: edge.downstream,
      kind: isFeedbackEdgeKind(nodeRoleById, edge.upstream, edge.downstream),
      eventSeq: matchedEvt?.seq ?? null,
      roundOrdinal: null,
      attemptOrdinal: null,
      receipt: null,
      fallbackSummary: matchedEvt?.body ?? null,
      fallbackPromptText: matchedEvt?.body ?? null,
    });
  }

  appendUnmatchedEventFeedbackEdges({
    events,
    nodes,
    linkedDagRun,
    nodeRoleById,
    coveredPairs,
    results,
  });
  return results;
}

function mergeReceiptsAndGraphEdges(params: {
  readonly nodes: readonly DagNodeView[];
  readonly edges: readonly { readonly upstream: string; readonly downstream: string }[];
  readonly receipts: readonly EdgeDispatchedPromptReceipt[];
  readonly linkedDagRun: DagRunView | null | undefined;
  readonly nodeRoleById: ReadonlyMap<string, WaveRoleKind>;
  readonly activeRoundOrdinal: number | null;
}): readonly HybridEdgeConnection[] {
  const { nodes, edges, receipts, linkedDagRun, nodeRoleById, activeRoundOrdinal } = params;
  if (receipts.length === 0) {
    return buildFallbackBoardEdges(nodes, edges, linkedDagRun, nodeRoleById);
  }
  const effectiveReceipts =
    activeRoundOrdinal === null
      ? receipts
      : receipts.filter((r) => r.roundOrdinal <= activeRoundOrdinal);

  const built: HybridEdgeConnection[] = [];
  const coveredPairs = new Set<string>();
  for (const receipt of effectiveReceipts) {
    const upstreamId = findMatchingNodeId(receipt.fromNodeId, nodes, linkedDagRun);
    const downstreamId = findMatchingNodeId(receipt.toNodeId, nodes, linkedDagRun);
    if (upstreamId === null || downstreamId === null) {
      continue;
    }
    coveredPairs.add(`${upstreamId}->${downstreamId}`);
    built.push({
      id: `seq-${String(receipt.eventSeq)}`,
      upstreamId,
      downstreamId,
      kind: isFeedbackEdgeKind(nodeRoleById, upstreamId, downstreamId),
      eventSeq: receipt.eventSeq,
      roundOrdinal: receipt.roundOrdinal,
      attemptOrdinal: receipt.attemptOrdinal,
      receipt,
      fallbackSummary: receipt.senderTurnSummary,
      fallbackPromptText: receipt.assembledCliPrompt,
    });
  }

  for (const edge of edges) {
    const key = `${edge.upstream}->${edge.downstream}`;
    if (!coveredPairs.has(key)) {
      built.push({
        id: key,
        upstreamId: edge.upstream,
        downstreamId: edge.downstream,
        kind: isFeedbackEdgeKind(nodeRoleById, edge.upstream, edge.downstream),
        eventSeq: null,
        roundOrdinal: null,
        attemptOrdinal: null,
        receipt: null,
        fallbackSummary: null,
        fallbackPromptText: null,
      });
    }
  }
  return built;
}

export function isEdgeSeqAvailableInRound(params: {
  readonly eventSeq: number;
  readonly nodes: readonly DagNodeView[];
  readonly edges: readonly { readonly upstream: string; readonly downstream: string }[];
  readonly linkedDagRun: DagRunView | null | undefined;
  readonly convergenceProjection: ConsoleDagRunConvergenceResponse | null | undefined;
  readonly roundOrdinal: number;
}): boolean {
  const nodeRoleById = new Map<string, WaveRoleKind>();
  for (const node of params.nodes) {
    nodeRoleById.set(node.nodeId, resolveDagNodeRoleKind(node, params.linkedDagRun));
  }
  const promptReceipts =
    params.convergenceProjection?.promptReceipts ?? params.linkedDagRun?.promptReceipts ?? [];
  const nextEdges = mergeReceiptsAndGraphEdges({
    nodes: params.nodes,
    edges: params.edges,
    receipts: promptReceipts,
    linkedDagRun: params.linkedDagRun,
    nodeRoleById,
    activeRoundOrdinal: params.roundOrdinal,
  });
  return nextEdges.some((edge) => edge.eventSeq === params.eventSeq);
}

function partitionHybridNodes(
  nodes: readonly DagNodeView[],
  linkedDagRun: DagRunView | null | undefined,
): {
  readonly nodeRoleById: ReadonlyMap<string, WaveRoleKind>;
  readonly usageByNodeId: ReadonlyMap<string, CliExecutionUsageReceipt>;
  readonly preNodes: readonly DagNodeView[];
  readonly loopLeftNodes: readonly DagNodeView[];
  readonly loopRightNodes: readonly DagNodeView[];
  readonly postNodes: readonly DagNodeView[];
} {
  const nodeRoleById = new Map<string, WaveRoleKind>();
  const usageByNodeId = new Map<string, CliExecutionUsageReceipt>();
  const preNodes: DagNodeView[] = [];
  const loopLeftNodes: DagNodeView[] = [];
  const loopRightNodes: DagNodeView[] = [];
  const postNodes: DagNodeView[] = [];

  for (const node of nodes) {
    const role = resolveDagNodeRoleKind(node, linkedDagRun);
    nodeRoleById.set(node.nodeId, role);
    const member = linkedDagRun?.members.find((m) => m.memberId === node.nodeId);
    const usage = node.usageReceipt ?? member?.usageReceipt ?? null;
    if (usage !== null) {
      usageByNodeId.set(node.nodeId, usage);
    }
    const zone = resolveMacroZoneForRole(role);
    if (zone === 'pre') preNodes.push(node);
    else if (zone === 'loop-left') loopLeftNodes.push(node);
    else if (zone === 'loop-right') loopRightNodes.push(node);
    else postNodes.push(node);
  }

  return { nodeRoleById, usageByNodeId, preNodes, loopLeftNodes, loopRightNodes, postNodes };
}

function resolveActiveRound(
  rounds: readonly ConvergenceRoundRecord[],
  selectedRoundOrdinal: number | null,
): ConvergenceRoundRecord | null {
  if (selectedRoundOrdinal !== null) {
    const matched = rounds.find((r) => r.roundOrdinal === selectedRoundOrdinal);
    if (matched !== undefined) return matched;
  }
  return rounds.at(-1) ?? null;
}

function resolveIsEscalated(
  linkedDagRun: DagRunView | null | undefined,
  rounds: readonly ConvergenceRoundRecord[],
): boolean {
  if (
    linkedDagRun?.state === 'HUMAN_REVIEW' ||
    linkedDagRun?.terminalDisposition === 'NEEDS_USER_DECISION'
  ) {
    return true;
  }
  return rounds.some(
    (r) => r.circuitTrippedKind !== null && r.circuitTrippedKind !== 'NONE',
  );
}

export function buildHybridStudioModel(params: {
  readonly nodes: readonly DagNodeView[];
  readonly edges: readonly { readonly upstream: string; readonly downstream: string }[];
  readonly linkedDagRun: DagRunView | null | undefined;
  readonly convergenceProjection: ConsoleDagRunConvergenceResponse | null | undefined;
  readonly selectedRoundOrdinal: number | null;
  readonly nodeStatusOf: (node: DagNodeView) => EffectiveDagNodeStatus;
}): HybridStudioModel {
  const { nodes, edges, linkedDagRun, convergenceProjection, selectedRoundOrdinal } = params;
  const partitioned = partitionHybridNodes(nodes, linkedDagRun);
  const loopSpec = convergenceProjection?.convergenceLoop ?? linkedDagRun?.convergenceLoop ?? null;
  const rounds = convergenceProjection?.rounds ?? linkedDagRun?.convergenceRounds ?? [];
  const promptReceipts =
    convergenceProjection?.promptReceipts ?? linkedDagRun?.promptReceipts ?? [];
  const activeRound = resolveActiveRound(rounds, selectedRoundOrdinal);
  const hasSixRoleTopology = Array.from(partitioned.nodeRoleById.values()).some(
    (r) => r === 'RESEARCHER' || r === 'REVIEWER' || r === 'SYNTHESIZER',
  );
  const hasHybridLoop = loopSpec !== null || rounds.length > 0 || hasSixRoleTopology;

  return {
    hasHybridLoop,
    loopSpec,
    rounds,
    activeRound,
    isEscalated: resolveIsEscalated(linkedDagRun, rounds),
    ...partitioned,
    edges: mergeReceiptsAndGraphEdges({
      nodes,
      edges,
      receipts: promptReceipts,
      linkedDagRun,
      nodeRoleById: partitioned.nodeRoleById,
      activeRoundOrdinal: selectedRoundOrdinal,
    }),
  };
}

export function computeSimpleLineDiff(beforeText: string, afterText: string): readonly LineDiffEntry[] {
  const beforeLines = beforeText.split(/\r?\n/);
  const afterLines = afterText.split(/\r?\n/);
  const beforeSet = new Set(beforeLines.map((l) => l.trim()).filter((l) => l.length > 0));
  const afterSet = new Set(afterLines.map((l) => l.trim()).filter((l) => l.length > 0));

  const out: LineDiffEntry[] = [];
  for (const line of beforeLines) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    if (!afterSet.has(trimmed)) {
      out.push({ kind: 'removed', text: line });
    }
  }
  for (const line of afterLines) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    out.push({
      kind: beforeSet.has(trimmed) ? 'same' : 'added',
      text: line,
    });
  }
  return out;
}

export function findPreviousAttemptReceipt(
  current: EdgeDispatchedPromptReceipt,
  allReceipts: readonly EdgeDispatchedPromptReceipt[],
): EdgeDispatchedPromptReceipt | null {
  const matchingEdge = allReceipts
    .filter(
      (candidate) =>
        candidate.toNodeId === current.toNodeId &&
        candidate.eventSeq < current.eventSeq &&
        (candidate.attemptOrdinal < current.attemptOrdinal ||
          candidate.roundOrdinal < current.roundOrdinal),
    )
    .sort((a, b) => a.eventSeq - b.eventSeq);
  return matchingEdge.at(-1) ?? null;
}

export function computeEffectiveNodeStatusForRound(params: {
  readonly baseStatus: EffectiveDagNodeStatus;
  readonly role: WaveRoleKind;
  readonly activeRound: ConvergenceRoundRecord | null;
  readonly isLatestRound: boolean;
}): EffectiveDagNodeStatus {
  const { baseStatus, role, activeRound, isLatestRound } = params;
  if (activeRound === null) {
    return baseStatus;
  }
  if (role === 'REVIEWER') {
    if (activeRound.reviewerVerdict === 'REJECTED') return 'stopped';
    if (activeRound.reviewerVerdict === 'APPROVED') return 'verified';
    if (activeRound.reviewerVerdict === 'PENDING') return 'running';
    return isLatestRound ? baseStatus : 'pending';
  }
  if (role === 'VERIFIER') {
    if (activeRound.verifierOutcome === 'SKIPPED_FAST_FAIL') return 'pending';
    if (activeRound.verifierOutcome === 'PASSED') return 'verified';
    if (activeRound.verifierOutcome === 'FAILED') return 'failed';
    if (activeRound.verifierOutcome === 'PENDING') return isLatestRound ? baseStatus : 'pending';
  }
  if (role === 'WORKER') {
    if (activeRound.reviewerVerdict === 'REJECTED') return 'stopped';
    if (activeRound.verifierOutcome === 'PASSED') return 'verified';
    if (activeRound.verifierOutcome === 'FAILED') return 'failed';
  }
  return baseStatus;
}
