import type { EdgeDispatchedPromptReceipt } from '../../../api/types';
import type { DagNodeView, DagRunEventView, DagRunView } from '../../types/uiModels';
import { extractRosterNameFromNodeTitle } from '../dagNodeSubagentSlots';
import type { WaveRoleKind } from '../waveDagProjection';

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

export interface LineDiffEntry {
  readonly kind: 'same' | 'added' | 'removed';
  readonly text: string;
}

function findNodeIdInList(
  normalized: string,
  nodes: readonly DagNodeView[],
): string | null {
  for (const node of nodes) {
    if (node.nodeId.toLowerCase() === normalized) {
      return node.nodeId;
    }
    const handle = extractRosterNameFromNodeTitle(node.title);
    if (handle !== null && handle === normalized) {
      return node.nodeId;
    }
  }
  return null;
}

export function findMatchingNodeId(
  rawIdentifier: string,
  nodes: readonly DagNodeView[],
  linkedDagRun: DagRunView | null | undefined,
): string | null {
  const normalized = rawIdentifier.trim().toLowerCase().replace(/^@/, '');
  if (normalized.length === 0 || normalized === 'system') {
    return null;
  }
  const directMatch = findNodeIdInList(normalized, nodes);
  if (directMatch !== null) {
    return directMatch;
  }
  const member = linkedDagRun?.members.find(
    (m) => m.memberId.toLowerCase() === normalized || m.rosterName.toLowerCase() === normalized,
  );
  if (member === undefined) {
    return null;
  }
  return nodes.find((n) => n.nodeId === member.memberId)?.nodeId ?? null;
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

function appendRecipientFeedbackEdges(params: {
  readonly evt: DagRunEventView;
  readonly upstreamId: string;
  readonly nodes: readonly DagNodeView[];
  readonly linkedDagRun: DagRunView | null | undefined;
  readonly nodeRoleById: ReadonlyMap<string, WaveRoleKind>;
  readonly coveredPairs: Set<string>;
  readonly results: HybridEdgeConnection[];
}): void {
  const { evt, upstreamId, nodes, linkedDagRun, nodeRoleById, coveredPairs, results } = params;
  for (const recipient of evt.recipients) {
    const downstreamId = findMatchingNodeId(recipient, nodes, linkedDagRun);
    if (downstreamId === null || downstreamId === upstreamId) continue;
    const pairKey = `${upstreamId}->${downstreamId}`;
    if (coveredPairs.has(pairKey)) continue;
    coveredPairs.add(pairKey);
    results.push({
      id: `${pairKey}-${String(evt.seq)}`,
      upstreamId,
      downstreamId,
      kind: isFeedbackEdgeKind(nodeRoleById, upstreamId, downstreamId),
      eventSeq: evt.seq,
      roundOrdinal: null,
      attemptOrdinal: null,
      receipt: null,
      fallbackSummary: evt.body,
      fallbackPromptText: evt.body,
    });
  }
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
    appendRecipientFeedbackEdges({ ...params, evt, upstreamId });
  }
}

function findLatestBoardEventForEdge(
  events: readonly DagRunEventView[],
  nodes: readonly DagNodeView[],
  edge: { readonly upstream: string; readonly downstream: string },
): DagRunEventView | undefined {
  const upNode = nodes.find((n) => n.nodeId === edge.upstream);
  const downNode = nodes.find((n) => n.nodeId === edge.downstream);
  const upHandle = upNode !== undefined ? extractRosterNameFromNodeTitle(upNode.title) : null;
  const downHandle = downNode !== undefined ? extractRosterNameFromNodeTitle(downNode.title) : null;
  if (upHandle === null || downHandle === null) {
    return undefined;
  }
  return events
    .filter(
      (evt) =>
        evt.authorName.toLowerCase() === upHandle &&
        evt.recipients.some((r) => r.toLowerCase() === downHandle),
    )
    .at(-1);
}

function buildSingleFallbackEdge(params: {
  readonly edge: { readonly upstream: string; readonly downstream: string };
  readonly events: readonly DagRunEventView[];
  readonly nodes: readonly DagNodeView[];
  readonly nodeRoleById: ReadonlyMap<string, WaveRoleKind>;
}): HybridEdgeConnection {
  const { edge, events, nodes, nodeRoleById } = params;
  const pairKey = `${edge.upstream}->${edge.downstream}`;
  const matchedEvt = findLatestBoardEventForEdge(events, nodes, edge);
  const seqSuffix = matchedEvt !== undefined ? `-${String(matchedEvt.seq)}` : '';
  return {
    id: `${pairKey}${seqSuffix}`,
    upstreamId: edge.upstream,
    downstreamId: edge.downstream,
    kind: isFeedbackEdgeKind(nodeRoleById, edge.upstream, edge.downstream),
    eventSeq: matchedEvt?.seq ?? null,
    roundOrdinal: null,
    attemptOrdinal: null,
    receipt: null,
    fallbackSummary: matchedEvt?.body ?? null,
    fallbackPromptText: matchedEvt?.body ?? null,
  };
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
    results.push(buildSingleFallbackEdge({ edge, events, nodes, nodeRoleById }));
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

function appendReceiptEdges(params: {
  readonly receipts: readonly EdgeDispatchedPromptReceipt[];
  readonly nodes: readonly DagNodeView[];
  readonly linkedDagRun: DagRunView | null | undefined;
  readonly nodeRoleById: ReadonlyMap<string, WaveRoleKind>;
  readonly coveredPairs: Set<string>;
  readonly built: HybridEdgeConnection[];
}): void {
  const { receipts, nodes, linkedDagRun, nodeRoleById, coveredPairs, built } = params;
  for (const receipt of receipts) {
    const upstreamId = findMatchingNodeId(receipt.fromNodeId, nodes, linkedDagRun);
    const downstreamId = findMatchingNodeId(receipt.toNodeId, nodes, linkedDagRun);
    if (upstreamId === null || downstreamId === null) continue;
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
}

export function mergeReceiptsAndGraphEdges(params: {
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
  appendReceiptEdges({
    receipts: effectiveReceipts,
    nodes,
    linkedDagRun,
    nodeRoleById,
    coveredPairs,
    built,
  });

  for (const edge of edges) {
    const key = `${edge.upstream}->${edge.downstream}`;
    if (coveredPairs.has(key)) continue;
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
  return built;
}

export function computeSimpleLineDiff(beforeText: string, afterText: string): readonly LineDiffEntry[] {
  const beforeLines = beforeText.split(/\r?\n/);
  const afterLines = afterText.split(/\r?\n/);
  const beforeSet = new Set(beforeLines.map((l) => l.trim()).filter((l) => l.length > 0));
  const afterSet = new Set(afterLines.map((l) => l.trim()).filter((l) => l.length > 0));

  const out: LineDiffEntry[] = [];
  for (const line of beforeLines) {
    const trimmed = line.trim();
    if (trimmed.length > 0 && !afterSet.has(trimmed)) {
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
