import type { DagRunState, EdgeDispatchedPromptReceipt } from '../../api/types';
import type { DagRunEventView, DagRunVerdictView } from '../types/uiModels';
import { isSystemPseudoNode } from './executionsModel';
import type {
  WorkbenchDiffLine,
  WorkbenchEdgeModel,
  WorkbenchHandoffItem,
  WorkbenchPromptItem,
  WorkbenchRoleBucket,
} from './workbenchTypes';

export interface NodeLookupEntry {
  readonly nodeId: string;
  readonly memberId: string | null;
  readonly handle: string;
  readonly roleBucket: WorkbenchRoleBucket;
  readonly turnsUsed: number;
  readonly verdict: DagRunVerdictView | null;
}

export interface NodeConnectionsResult {
  readonly edges: readonly WorkbenchEdgeModel[];
  readonly receivedByNode: ReadonlyMap<string, readonly WorkbenchPromptItem[]>;
  readonly outgoingByNode: ReadonlyMap<string, readonly WorkbenchHandoffItem[]>;
  readonly hasFeedbackEdge: boolean;
}

interface ConnectionAccumulator {
  readonly nodes: readonly NodeLookupEntry[];
  readonly nodeById: ReadonlyMap<string, NodeLookupEntry>;
  readonly edges: WorkbenchEdgeModel[];
  readonly receivedMap: Map<string, WorkbenchPromptItem[]>;
  readonly outgoingMap: Map<string, WorkbenchHandoffItem[]>;
  readonly coveredSeqTargets: Set<string>;
  readonly coveredPairs: Set<string>;
}

function normalizeHandleKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@/, '');
}

export function resolveNodeIdByIdentifier(
  raw: string,
  nodes: readonly NodeLookupEntry[],
): string | null {
  const key = normalizeHandleKey(raw);
  if (key.length === 0) return null;
  const match = nodes.find(
    (node) =>
      node.nodeId.toLowerCase() === key ||
      node.memberId?.toLowerCase() === key ||
      normalizeHandleKey(node.handle) === key,
  );
  return match?.nodeId ?? null;
}

function isFeedbackDirection(
  fromRole: WorkbenchRoleBucket | undefined,
  toRole: WorkbenchRoleBucket | undefined,
  hasRejectionText: boolean,
): boolean {
  return hasRejectionText || ((fromRole === 'REVIEWER' || fromRole === 'VERIFIER') && toRole === 'WORKER');
}

export function computePromptLineDiff(
  previousText: string,
  currentText: string,
): readonly WorkbenchDiffLine[] {
  const prevLines = previousText.split(/\r?\n/);
  const currLines = currentText.split(/\r?\n/);
  const prevSet = new Set(prevLines);
  const currSet = new Set(currLines);
  const removed: WorkbenchDiffLine[] = prevLines
    .filter((line) => !currSet.has(line) && line.trim().length > 0)
    .map((line) => ({ kind: 'removed', text: `- ${line}` }));
  const current: WorkbenchDiffLine[] = currLines
    .filter((line) => line.trim().length > 0)
    .map((line) =>
      prevSet.has(line) ? { kind: 'same', text: line } : { kind: 'added', text: `+ ${line}` },
    );
  return [...removed, ...current].slice(0, 64);
}

function buildFeedbackDiffLines(
  receipt: EdgeDispatchedPromptReceipt,
  previous: EdgeDispatchedPromptReceipt | undefined,
): readonly WorkbenchDiffLine[] | null {
  if (previous !== undefined) {
    return computePromptLineDiff(previous.assembledCliPrompt, receipt.assembledCliPrompt);
  }
  const feedback = receipt.structuredHandoffPacket.rejectionFeedback;
  return feedback.length > 0 ? feedback.map((line) => ({ kind: 'added', text: `+ ${line}` })) : null;
}

function pushMapItem<K, V>(map: Map<K, V[]>, key: K, item: V): void {
  const existing = map.get(key);
  if (existing !== undefined) existing.push(item);
  else map.set(key, [item]);
}

function recordOutgoingDirectedEdge(params: {
  readonly acc: ConnectionAccumulator;
  readonly idPrefix: string;
  readonly seq: number;
  readonly fromNodeId: string | null;
  readonly toNodeId: string;
  readonly isFeedback: boolean;
  readonly roundOrdinal: number;
  readonly attemptOrdinal: number;
  readonly receipt: EdgeDispatchedPromptReceipt | null;
  readonly sha256: string | null;
  readonly summary: string;
  readonly fullPromptText: string;
  readonly verifiedReceipt: boolean;
}): void {
  const {
    acc,
    idPrefix,
    seq,
    fromNodeId,
    toNodeId,
    isFeedback,
    roundOrdinal,
    attemptOrdinal,
    receipt,
    sha256,
    summary,
    fullPromptText,
    verifiedReceipt,
  } = params;
  const toNode = acc.nodeById.get(toNodeId);
  if (fromNodeId === null || fromNodeId === toNodeId || toNode === undefined) return;
  const kind = isFeedback ? 'feedback' : 'handoff';
  acc.coveredPairs.add(`${fromNodeId}->${toNodeId}`);
  acc.edges.push({
    id: `${idPrefix}-edge-${String(seq)}-${fromNodeId}-${toNodeId}`,
    seq,
    fromNodeId,
    toNodeId,
    kind,
    roundOrdinal,
    attemptOrdinal,
    receipt,
  });
  pushMapItem(acc.outgoingMap, fromNodeId, {
    id: `${idPrefix}-out-${String(seq)}-${toNodeId}`,
    seq,
    roundOrdinal,
    toNodeId,
    toHandle: toNode.handle,
    kind,
    sha256,
    summary,
    fullPromptText,
    verifiedReceipt,
  });
}

function registerSingleReceipt(
  acc: ConnectionAccumulator,
  receipt: EdgeDispatchedPromptReceipt,
  previousByTarget: Map<string, EdgeDispatchedPromptReceipt>,
): void {
  const toNodeId = resolveNodeIdByIdentifier(receipt.toNodeId, acc.nodes);
  if (toNodeId === null) return;
  const fromNodeId = isSystemPseudoNode(receipt.fromNodeId)
    ? null
    : resolveNodeIdByIdentifier(receipt.fromNodeId, acc.nodes);
  const fromNode = fromNodeId !== null ? acc.nodeById.get(fromNodeId) : undefined;
  const toNode = acc.nodeById.get(toNodeId);
  const isFeedback = isFeedbackDirection(
    fromNode?.roleBucket,
    toNode?.roleBucket,
    receipt.structuredHandoffPacket.rejectionFeedback.length > 0,
  );
  const diffLines = buildFeedbackDiffLines(receipt, previousByTarget.get(toNodeId));
  previousByTarget.set(toNodeId, receipt);
  acc.coveredSeqTargets.add(`${String(receipt.eventSeq)}->${toNodeId}`);

  pushMapItem(acc.receivedMap, toNodeId, {
    id: `rcpt-${String(receipt.eventSeq)}-${toNodeId}`,
    seq: receipt.eventSeq,
    roundOrdinal: receipt.roundOrdinal,
    attemptOrdinal: receipt.attemptOrdinal,
    fromNodeId,
    fromLabel: fromNode?.handle ?? receipt.fromNodeId,
    isFeedback,
    sha256: receipt.dispatchedPromptSha256,
    verifiedReceipt: true,
    needsFetch: false,
    summary: receipt.senderTurnSummary,
    briefText: receipt.senderTurnSummary,
    cliFullText: receipt.assembledCliPrompt,
    structuredPacket: receipt.structuredHandoffPacket,
    diffLines,
  });

  recordOutgoingDirectedEdge({
    acc,
    idPrefix: 'rcpt',
    seq: receipt.eventSeq,
    fromNodeId,
    toNodeId,
    isFeedback,
    roundOrdinal: receipt.roundOrdinal,
    attemptOrdinal: receipt.attemptOrdinal,
    receipt,
    sha256: receipt.dispatchedPromptSha256,
    summary: receipt.senderTurnSummary,
    fullPromptText: receipt.assembledCliPrompt,
    verifiedReceipt: true,
  });
}

function summarizeEventBody(body: string): string {
  const firstLine =
    body
      .split(/\r?\n/)
      .map((line) => line.replace(/^[#>*\s-]+/, '').trim())
      .find((line) => line.length > 0 && !line.startsWith('@')) ?? body.trim();
  return firstLine.length > 140 ? `${firstLine.slice(0, 140).trimEnd()}…` : firstLine;
}

function registerSingleEventRecipient(
  acc: ConnectionAccumulator,
  evt: DagRunEventView,
  fromNodeId: string | null,
  recipient: string,
  summary: string,
): void {
  const toNodeId = resolveNodeIdByIdentifier(recipient, acc.nodes);
  if (toNodeId === null || toNodeId === fromNodeId) return;
  const seqKey = `${String(evt.seq)}->${toNodeId}`;
  if (acc.coveredSeqTargets.has(seqKey)) return;
  acc.coveredSeqTargets.add(seqKey);

  const fromNode = fromNodeId !== null ? acc.nodeById.get(fromNodeId) : undefined;
  const toNode = acc.nodeById.get(toNodeId);
  const isFeedback = isFeedbackDirection(fromNode?.roleBucket, toNode?.roleBucket, false);

  pushMapItem(acc.receivedMap, toNodeId, {
    id: `evt-${String(evt.seq)}-${toNodeId}`,
    seq: evt.seq,
    roundOrdinal: 1,
    attemptOrdinal: 1,
    fromNodeId,
    fromLabel: fromNode?.handle ?? 'System',
    isFeedback,
    sha256: null,
    verifiedReceipt: false,
    needsFetch: true,
    summary,
    briefText: evt.body,
    cliFullText: evt.body,
    structuredPacket: null,
    diffLines: null,
  });

  recordOutgoingDirectedEdge({
    acc,
    idPrefix: 'evt',
    seq: evt.seq,
    fromNodeId,
    toNodeId,
    isFeedback,
    roundOrdinal: 1,
    attemptOrdinal: 1,
    receipt: null,
    sha256: null,
    summary,
    fullPromptText: evt.body,
    verifiedReceipt: false,
  });
}

function addFallbackSyncPair(
  acc: ConnectionAccumulator,
  fromId: string,
  toNode: NodeLookupEntry,
  convergedTreeHex: string | null,
): void {
  const pairKey = `${fromId}->${toNode.nodeId}`;
  if (acc.coveredPairs.has(pairKey)) return;
  acc.coveredPairs.add(pairKey);
  acc.edges.push({
    id: `sync-${pairKey}`,
    seq: null,
    fromNodeId: fromId,
    toNodeId: toNode.nodeId,
    kind: 'sync',
    roundOrdinal: 1,
    attemptOrdinal: 1,
    receipt: null,
  });
  pushMapItem(acc.outgoingMap, fromId, {
    id: `sync-out-${pairKey}`,
    seq: null,
    roundOrdinal: 1,
    toNodeId: toNode.nodeId,
    toHandle: toNode.handle,
    kind: 'sync',
    sha256: convergedTreeHex,
    summary: '',
    fullPromptText: '',
    verifiedReceipt: false,
  });
}

function addExplicitStructuralLinks(
  acc: ConnectionAccumulator,
  structuralEdges: readonly { readonly upstream: string; readonly downstream: string }[],
): void {
  for (const link of structuralEdges) {
    const pairKey = `${link.upstream}->${link.downstream}`;
    if (acc.coveredPairs.has(pairKey) || !acc.nodeById.has(link.upstream) || !acc.nodeById.has(link.downstream)) {
      continue;
    }
    acc.coveredPairs.add(pairKey);
    acc.edges.push({
      id: `struct-${pairKey}`,
      seq: null,
      fromNodeId: link.upstream,
      toNodeId: link.downstream,
      kind: 'sync',
      roundOrdinal: 1,
      attemptOrdinal: 1,
      receipt: null,
    });
  }
}

function hasNoOutgoing(acc: ConnectionAccumulator, nodeId: string): boolean {
  return (acc.outgoingMap.get(nodeId)?.length ?? 0) === 0;
}

function addVerifierSettlementHandoffs(acc: ConnectionAccumulator, runState: DagRunState): void {
  for (const node of acc.nodes) {
    if (node.verdict === null || !hasNoOutgoing(acc, node.nodeId)) continue;
    pushMapItem(acc.outgoingMap, node.nodeId, {
      id: `settle-${node.nodeId}`,
      seq: null,
      roundOrdinal: 1,
      toNodeId: null,
      toHandle: runState,
      kind: 'settle',
      sha256: node.verdict.reviewedDiffDigestHex,
      summary: '',
      fullPromptText: node.verdict.rationale,
      verifiedReceipt: false,
    });
  }
}

function addImplicitPipelineSyncEdges(
  acc: ConnectionAccumulator,
  runState: DagRunState,
  convergedTreeHex: string | null,
): void {
  const workers = acc.nodes.filter((n) => n.roleBucket === 'WORKER');
  const coord = acc.nodes.find((n) => n.roleBucket === 'COORDINATOR');
  if (coord !== undefined && hasNoOutgoing(acc, coord.nodeId)) {
    for (const worker of workers) addFallbackSyncPair(acc, coord.nodeId, worker, convergedTreeHex);
  }
  const gate = acc.nodes.find((n) => n.roleBucket === 'VERIFIER' || n.roleBucket === 'REVIEWER');
  if (gate !== undefined) {
    for (const worker of workers) {
      if (hasNoOutgoing(acc, worker.nodeId)) addFallbackSyncPair(acc, worker.nodeId, gate, convergedTreeHex);
    }
  }
  addVerifierSettlementHandoffs(acc, runState);
}

export function buildWorkbenchConnections(params: {
  readonly nodes: readonly NodeLookupEntry[];
  readonly receipts: readonly EdgeDispatchedPromptReceipt[];
  readonly events: readonly DagRunEventView[];
  readonly structuralEdges: readonly { readonly upstream: string; readonly downstream: string }[];
  readonly runState: DagRunState;
  readonly convergedTreeHex: string | null;
}): NodeConnectionsResult {
  const acc: ConnectionAccumulator = {
    nodes: params.nodes,
    nodeById: new Map(params.nodes.map((n) => [n.nodeId, n])),
    edges: [],
    receivedMap: new Map(),
    outgoingMap: new Map(),
    coveredSeqTargets: new Set(),
    coveredPairs: new Set(),
  };
  const previousByTarget = new Map<string, EdgeDispatchedPromptReceipt>();
  for (const receipt of [...params.receipts].sort((a, b) => a.eventSeq - b.eventSeq)) {
    registerSingleReceipt(acc, receipt, previousByTarget);
  }
  for (const evt of params.events) {
    const fromIsSystem = evt.authorKind === 'SYSTEM' || isSystemPseudoNode(evt.authorName);
    const fromNodeId = fromIsSystem ? null : resolveNodeIdByIdentifier(evt.authorName, acc.nodes);
    const summary = summarizeEventBody(evt.body);
    for (const recipient of evt.recipients) {
      registerSingleEventRecipient(acc, evt, fromNodeId, recipient, summary);
    }
  }
  addExplicitStructuralLinks(acc, params.structuralEdges);
  addImplicitPipelineSyncEdges(acc, params.runState, params.convergedTreeHex);

  return {
    edges: acc.edges,
    receivedByNode: acc.receivedMap,
    outgoingByNode: acc.outgoingMap,
    hasFeedbackEdge: acc.edges.some((e) => e.kind === 'feedback'),
  };
}
