import type { DagEdgeView, DagNodeView } from '../types/uiModels';
import {
  extractCleanResponseFromStreamText,
  resolveNodeWaveIndex,
  type WaveProjectedMemberMeta,
} from './waveDagProjection';

export interface DagNodeRerunPlanInput {
  readonly nodes: readonly DagNodeView[];
  readonly edges: readonly DagEdgeView[];
  readonly targetWaveIndex: number;
  readonly targetNodeId?: string | undefined;
  readonly memberByNodeId?: ReadonlyMap<string, WaveProjectedMemberMeta> | undefined;
  /** Nodes that must rerun regardless of status (e.g. verified but no persisted output). */
  readonly forceRerunNodeIds?: ReadonlySet<string> | undefined;
}

export interface DagNodeRerunPlan {
  readonly targetNodeId: string | null;
  readonly effectiveStartWaveIndex: number;
  readonly nodesToRerun: ReadonlySet<string>;
  readonly reusedNodeIds: ReadonlySet<string>;
  readonly reusedRosterNames: ReadonlySet<string>;
}

export function normalizeDagRosterKey(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function resolveDagNodeRosterKey(
  node: DagNodeView,
  meta?: WaveProjectedMemberMeta,
): string {
  if (meta?.handle !== undefined && meta.handle.trim().length > 0) {
    return normalizeDagRosterKey(meta.handle);
  }
  const atHandleMatch = /@([a-z0-9][a-z0-9_-]*)/i.exec(node.title);
  if (atHandleMatch?.[1] !== undefined) {
    return normalizeDagRosterKey(atHandleMatch[1]);
  }
  return normalizeDagRosterKey(node.nodeId);
}

function buildOutgoingAdjacency(
  nodes: readonly DagNodeView[],
  edges: readonly DagEdgeView[],
): ReadonlyMap<string, readonly string[]> {
  const outgoing = new Map<string, Set<string>>();
  const link = (from: string, to: string): void => {
    const existing = outgoing.get(from);
    if (existing !== undefined) {
      existing.add(to);
    } else {
      outgoing.set(from, new Set([to]));
    }
  };
  for (const edge of edges) {
    link(edge.upstream, edge.downstream);
  }
  for (const node of nodes) {
    for (const dep of node.waitingOn) {
      link(dep, node.nodeId);
    }
  }
  const frozen = new Map<string, readonly string[]>();
  for (const [key, targets] of outgoing.entries()) {
    frozen.set(key, [...targets]);
  }
  return frozen;
}

function expandDownstreamClosure(
  seeds: readonly string[],
  outgoing: ReadonlyMap<string, readonly string[]>,
): Set<string> {
  const visited = new Set<string>();
  const queue: string[] = [];
  for (const seed of seeds) {
    if (!visited.has(seed)) {
      visited.add(seed);
      queue.push(seed);
    }
  }
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined) {
      break;
    }
    const nextTargets = outgoing.get(current) ?? [];
    for (const target of nextTargets) {
      if (!visited.has(target)) {
        visited.add(target);
        queue.push(target);
      }
    }
  }
  return visited;
}

/**
 * Computes exact node-specific downstream rerun & verified-reuse sets.
 *
 * - Clicking a node marks that node and all transitive downstream nodes for rerun.
 * - Any upstream or sibling node outside the downstream closure is reused ONLY if its
 *   current status is `verified`; unverified (`failed`/`stopped`/`pending`/etc.) nodes
 *   are never falsely marked reused and are added (with their downstream closure) to rerun.
 */
export function computeDagNodeRerunPlan(input: DagNodeRerunPlanInput): DagNodeRerunPlan {
  const { nodes, edges, targetWaveIndex, targetNodeId, memberByNodeId, forceRerunNodeIds } = input;
  if (nodes.length === 0) {
    return {
      targetNodeId: targetNodeId ?? null,
      effectiveStartWaveIndex: Math.max(0, targetWaveIndex),
      nodesToRerun: new Set<string>(),
      reusedNodeIds: new Set<string>(),
      reusedRosterNames: new Set<string>(),
    };
  }

  const waveByNodeId = new Map<string, number>();
  for (const node of nodes) {
    const waveIdx =
      memberByNodeId?.get(node.nodeId)?.waveIndex ??
      resolveNodeWaveIndex(nodes, edges, node.nodeId);
    waveByNodeId.set(node.nodeId, waveIdx);
  }

  const outgoing = buildOutgoingAdjacency(nodes, edges);
  const matchedTarget =
    targetNodeId !== undefined ? nodes.find((item) => item.nodeId === targetNodeId) : undefined;

  const initialSeeds: string[] =
    matchedTarget !== undefined
      ? [matchedTarget.nodeId]
      : nodes
          .filter((node) => (waveByNodeId.get(node.nodeId) ?? 0) >= targetWaveIndex)
          .map((node) => node.nodeId);

  let nodesToRerun = expandDownstreamClosure(initialSeeds, outgoing);

  // Any node outside the target closure that is NOT verified/completed cannot be reused;
  // add it and its downstream dependents to the rerun set.
  const isNodeVerified = (node: DagNodeView): boolean =>
    node.status === 'completed' && node.lifecycle === 'completed';
  const unverifiedNonRerun = nodes
    .filter(
      (node) =>
        !nodesToRerun.has(node.nodeId) &&
        (!isNodeVerified(node) || forceRerunNodeIds?.has(node.nodeId) === true),
    )
    .map((node) => node.nodeId);
  if (unverifiedNonRerun.length > 0) {
    nodesToRerun = expandDownstreamClosure([...nodesToRerun, ...unverifiedNonRerun], outgoing);
  }

  const reusedNodeIds = new Set<string>();
  const reusedRosterNames = new Set<string>();
  let minRerunWave = Number.POSITIVE_INFINITY;

  for (const node of nodes) {
    const waveIdx = waveByNodeId.get(node.nodeId) ?? 0;
    if (nodesToRerun.has(node.nodeId)) {
      if (waveIdx < minRerunWave) {
        minRerunWave = waveIdx;
      }
      continue;
    }
    reusedNodeIds.add(node.nodeId);
    reusedRosterNames.add(resolveDagNodeRosterKey(node, memberByNodeId?.get(node.nodeId)));
  }

  const effectiveStartWaveIndex = Number.isFinite(minRerunWave)
    ? Math.max(0, minRerunWave)
    : Math.max(0, targetWaveIndex);

  return {
    targetNodeId: matchedTarget?.nodeId ?? null,
    effectiveStartWaveIndex,
    nodesToRerun,
    reusedNodeIds,
    reusedRosterNames,
  };
}

export interface ReusedNodesContextResult {
  readonly priorWaveContext: string;
  readonly reusedOutputsByRosterName: ReadonlyMap<string, string>;
}

interface ReusedNodeOutputSources {
  readonly memberByNodeId?: ReadonlyMap<string, WaveProjectedMemberMeta> | undefined;
  readonly streamTextByNodeId?: ReadonlyMap<string, string> | undefined;
}

interface ResolvedReusedNodeOutput {
  readonly rawForSeed: string;
  readonly clean: string;
}

/** Returns the node's real persisted output, or `null` when none exists (never fabricated). */
function resolveReusedNodeOutput(
  nodeId: string,
  sources: ReusedNodeOutputSources,
): ResolvedReusedNodeOutput | null {
  const streamRaw = sources.streamTextByNodeId?.get(nodeId);
  if (streamRaw !== undefined && streamRaw.trim().length > 0) {
    const cleanedStream = extractCleanResponseFromStreamText(streamRaw);
    return { rawForSeed: streamRaw, clean: cleanedStream.length > 0 ? cleanedStream : streamRaw.trim() };
  }
  const meta = sources.memberByNodeId?.get(nodeId);
  const fallbackRaw = meta?.output ?? meta?.detail ?? '';
  const cleanedFallback =
    fallbackRaw.length > 0 ? extractCleanResponseFromStreamText(fallbackRaw) : '';
  return cleanedFallback.length > 0 ? { rawForSeed: cleanedFallback, clean: cleanedFallback } : null;
}

/**
 * Builds both the verbatim handoff context (`priorWaveContext`) for downstream agents
 * AND the per-roster preserved output map (`reusedOutputsByRosterName`) so reused nodes
 * in the new DAG run immediately retain their full output in `streamStore`. Only nodes with
 * a real persisted output are emitted; callers must rerun the rest (see `settleRerunPlanAgainstOutputs`).
 */
export function buildPriorContextAndOutputsForReusedNodes(params: {
  readonly nodes: readonly DagNodeView[];
  readonly edges: readonly DagEdgeView[];
  readonly reusedNodeIds: ReadonlySet<string>;
  readonly memberByNodeId?: ReadonlyMap<string, WaveProjectedMemberMeta> | undefined;
  readonly streamTextByNodeId?: ReadonlyMap<string, string> | undefined;
  readonly maxCharsPerNode?: number | undefined;
}): ReusedNodesContextResult {
  const { nodes, edges, reusedNodeIds, memberByNodeId, maxCharsPerNode = 40_000 } = params;
  const lines: string[] = [];
  const reusedOutputsByRosterName = new Map<string, string>();
  const orderedReused = nodes
    .filter((node) => reusedNodeIds.has(node.nodeId))
    .map((node) => ({
      node,
      waveIdx:
        memberByNodeId?.get(node.nodeId)?.waveIndex ??
        resolveNodeWaveIndex(nodes, edges, node.nodeId),
    }))
    .sort((a, b) => a.waveIdx - b.waveIdx);

  for (const { node, waveIdx } of orderedReused) {
    const output = resolveReusedNodeOutput(node.nodeId, params);
    if (output === null) {
      continue;
    }
    reusedOutputsByRosterName.set(
      resolveDagNodeRosterKey(node, memberByNodeId?.get(node.nodeId)),
      output.rawForSeed,
    );
    const snippet =
      output.clean.length > maxCharsPerNode
        ? `${output.clean.slice(0, maxCharsPerNode - 1)}…`
        : output.clean;
    lines.push(`[Stage ${String(waveIdx + 1)} · ${node.title}] (verified)\n${snippet}`);
  }

  return {
    priorWaveContext: lines.join('\n\n'),
    reusedOutputsByRosterName,
  };
}

/**
 * Fail-closed reuse: any planned-reused node without a real persisted output is forced to rerun
 * (with its downstream closure), then the handoff context is built from the remaining reused nodes.
 */
export function settleRerunPlanAgainstOutputs(params: {
  readonly planInput: DagNodeRerunPlanInput;
  readonly plan: DagNodeRerunPlan;
  readonly streamTextByNodeId?: ReadonlyMap<string, string> | undefined;
}): ReusedNodesContextResult & { readonly plan: DagNodeRerunPlan } {
  const { planInput, streamTextByNodeId } = params;
  const sources: ReusedNodeOutputSources = {
    memberByNodeId: planInput.memberByNodeId,
    streamTextByNodeId,
  };
  const outputMissing = [...params.plan.reusedNodeIds].filter(
    (nodeId) => resolveReusedNodeOutput(nodeId, sources) === null,
  );
  const plan =
    outputMissing.length === 0
      ? params.plan
      : computeDagNodeRerunPlan({ ...planInput, forceRerunNodeIds: new Set(outputMissing) });
  const context = buildPriorContextAndOutputsForReusedNodes({
    nodes: planInput.nodes,
    edges: planInput.edges,
    reusedNodeIds: plan.reusedNodeIds,
    memberByNodeId: planInput.memberByNodeId,
    streamTextByNodeId,
  });
  return { plan, ...context };
}
