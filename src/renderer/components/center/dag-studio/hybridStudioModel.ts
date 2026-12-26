import type {
  CliExecutionUsageReceipt,
  ConsoleDagRunConvergenceResponse,
  ConvergenceLoopSpec,
  ConvergenceRoundRecord,
} from '../../../api/types';
import type { DagNodeView, DagRunView } from '../../types/uiModels';
import type { EffectiveDagNodeStatus } from '../DagStudioStageGraph';
import { extractRosterNameFromNodeTitle } from '../dagNodeSubagentSlots';
import { normalizeWaveRoleKind, type WaveRoleKind } from '../waveDagProjection';
import {
  computeSimpleLineDiff,
  findPreviousAttemptReceipt,
  mergeReceiptsAndGraphEdges,
  type HybridEdgeConnection,
  type LineDiffEntry,
} from './hybridStudioEdges';

export {
  computeSimpleLineDiff,
  findPreviousAttemptReceipt,
  type HybridEdgeConnection,
  type LineDiffEntry,
};

export type HybridMacroZoneKind = 'pre' | 'loop-left' | 'loop-right' | 'post';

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

const PREFIX_ROLE_HINTS: readonly (readonly [string, WaveRoleKind])[] = [
  ['researcher', 'RESEARCHER'],
  ['coordinator', 'COORDINATOR'],
  ['reviewer', 'REVIEWER'],
  ['verifier', 'VERIFIER'],
  ['synthesizer', 'SYNTHESIZER'],
  ['worker', 'WORKER'],
];

const TITLE_ROLE_HINTS: readonly (readonly [readonly string[], WaveRoleKind])[] = [
  [['감사'], 'REVIEWER'],
  [['탐색', '조사'], 'RESEARCHER'],
  [['통합', '종합'], 'SYNTHESIZER'],
  [['검증'], 'VERIFIER'],
  [['설계', '조율'], 'COORDINATOR'],
];

function inferRoleFromHandleOrTitle(handle: string | null, title: string): WaveRoleKind {
  if (handle !== null) {
    const matchedPrefix = PREFIX_ROLE_HINTS.find(([prefix]) => handle.startsWith(prefix));
    if (matchedPrefix !== undefined) return matchedPrefix[1];
  }
  const matchedTitle = TITLE_ROLE_HINTS.find(([keywords]) =>
    keywords.some((keyword) => title.includes(keyword)),
  );
  return matchedTitle !== undefined ? matchedTitle[1] : 'WORKER';
}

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
  return inferRoleFromHandleOrTitle(handle, node.title);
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

function pushNodeToMacroBucket(
  zone: HybridMacroZoneKind,
  node: DagNodeView,
  buckets: {
    readonly preNodes: DagNodeView[];
    readonly loopLeftNodes: DagNodeView[];
    readonly loopRightNodes: DagNodeView[];
    readonly postNodes: DagNodeView[];
  },
): void {
  if (zone === 'pre') buckets.preNodes.push(node);
  else if (zone === 'loop-left') buckets.loopLeftNodes.push(node);
  else if (zone === 'loop-right') buckets.loopRightNodes.push(node);
  else buckets.postNodes.push(node);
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
  const buckets = { preNodes, loopLeftNodes, loopRightNodes, postNodes };

  for (const node of nodes) {
    const role = resolveDagNodeRoleKind(node, linkedDagRun);
    nodeRoleById.set(node.nodeId, role);
    const member = linkedDagRun?.members.find((m) => m.memberId === node.nodeId);
    const usage = node.usageReceipt ?? member?.usageReceipt ?? null;
    if (usage !== null) {
      usageByNodeId.set(node.nodeId, usage);
    }
    pushNodeToMacroBucket(resolveMacroZoneForRole(role), node, buckets);
  }

  return { nodeRoleById, usageByNodeId, ...buckets };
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

function resolveLoopSpec(
  linkedDagRun: DagRunView | null | undefined,
  convergenceProjection: ConsoleDagRunConvergenceResponse | null | undefined,
): ConvergenceLoopSpec | null {
  return convergenceProjection?.convergenceLoop ?? linkedDagRun?.convergenceLoop ?? null;
}

function resolveConvergenceRounds(
  linkedDagRun: DagRunView | null | undefined,
  convergenceProjection: ConsoleDagRunConvergenceResponse | null | undefined,
): readonly ConvergenceRoundRecord[] {
  return convergenceProjection?.rounds ?? linkedDagRun?.convergenceRounds ?? [];
}

function resolveConvergenceInputs(
  linkedDagRun: DagRunView | null | undefined,
  convergenceProjection: ConsoleDagRunConvergenceResponse | null | undefined,
) {
  return {
    loopSpec: resolveLoopSpec(linkedDagRun, convergenceProjection),
    rounds: resolveConvergenceRounds(linkedDagRun, convergenceProjection),
    promptReceipts:
      convergenceProjection?.promptReceipts ?? linkedDagRun?.promptReceipts ?? [],
  };
}

function hasSixRoleNodes(nodeRoleById: ReadonlyMap<string, WaveRoleKind>): boolean {
  return Array.from(nodeRoleById.values()).some(
    (role) => role === 'RESEARCHER' || role === 'REVIEWER' || role === 'SYNTHESIZER',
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
  const { loopSpec, rounds, promptReceipts } = resolveConvergenceInputs(
    linkedDagRun,
    convergenceProjection,
  );
  const activeRound = resolveActiveRound(rounds, selectedRoundOrdinal);
  const hasHybridLoop =
    loopSpec !== null || rounds.length > 0 || hasSixRoleNodes(partitioned.nodeRoleById);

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

function resolveReviewerRoundStatus(
  activeRound: ConvergenceRoundRecord,
  baseStatus: EffectiveDagNodeStatus,
  isLatestRound: boolean,
): EffectiveDagNodeStatus {
  if (activeRound.reviewerVerdict === 'REJECTED') return 'stopped';
  if (activeRound.reviewerVerdict === 'APPROVED') return 'verified';
  if (activeRound.reviewerVerdict === 'PENDING') return 'running';
  return isLatestRound ? baseStatus : 'pending';
}

function resolveVerifierRoundStatus(
  activeRound: ConvergenceRoundRecord,
  baseStatus: EffectiveDagNodeStatus,
  isLatestRound: boolean,
): EffectiveDagNodeStatus {
  if (activeRound.verifierOutcome === 'SKIPPED_FAST_FAIL') return 'pending';
  if (activeRound.verifierOutcome === 'PASSED') return 'verified';
  if (activeRound.verifierOutcome === 'FAILED') return 'failed';
  if (activeRound.verifierOutcome === 'PENDING') return isLatestRound ? baseStatus : 'pending';
  return baseStatus;
}

function resolveWorkerRoundStatus(
  activeRound: ConvergenceRoundRecord,
  baseStatus: EffectiveDagNodeStatus,
): EffectiveDagNodeStatus {
  if (activeRound.reviewerVerdict === 'REJECTED') return 'stopped';
  if (activeRound.verifierOutcome === 'PASSED') return 'verified';
  if (activeRound.verifierOutcome === 'FAILED') return 'failed';
  return baseStatus;
}

export function computeEffectiveNodeStatusForRound(params: {
  readonly baseStatus: EffectiveDagNodeStatus;
  readonly role: WaveRoleKind;
  readonly activeRound: ConvergenceRoundRecord | null;
  readonly isLatestRound: boolean;
}): EffectiveDagNodeStatus {
  const { baseStatus, role, activeRound, isLatestRound } = params;
  if (activeRound === null) return baseStatus;
  if (role === 'REVIEWER') return resolveReviewerRoundStatus(activeRound, baseStatus, isLatestRound);
  if (role === 'VERIFIER') return resolveVerifierRoundStatus(activeRound, baseStatus, isLatestRound);
  if (role === 'WORKER') return resolveWorkerRoundStatus(activeRound, baseStatus);
  return baseStatus;
}
