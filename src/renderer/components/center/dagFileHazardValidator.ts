export type DagHazardKind =
  | 'WAW'
  | 'RAW'
  | 'WAR'
  | 'CYCLE'
  | 'UNKNOWN_DEPENDENCY'
  | 'UNSAFE_PATH';

export interface DagHazardNodeInput {
  readonly id: string;
  readonly dependencies: readonly string[];
  readonly readFiles: readonly string[];
  readonly writeFiles: readonly string[];
}

export interface DagFileHazard {
  readonly kind: DagHazardKind;
  readonly nodeA: string;
  readonly nodeB: string | null;
  readonly filePath: string | null;
  readonly description: string;
}

export interface DagHazardValidationResult {
  readonly valid: boolean;
  readonly hazards: readonly DagFileHazard[];
  readonly waves: readonly (readonly string[])[];
  readonly cycleNodeIds: readonly string[];
}

function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function isSafeRepoRelativePath(rawPath: string): boolean {
  if (hasControlCharacter(rawPath)) {
    return false;
  }
  const trimmed = rawPath.trim();
  if (trimmed.length === 0) {
    return false;
  }
  if (trimmed.startsWith('/') || trimmed.includes('\\') || /^[a-zA-Z]:/.test(trimmed)) {
    return false;
  }
  const segments = trimmed.split('/');
  for (const segment of segments) {
    if (
      segment.length === 0 ||
      segment === '.' ||
      segment === '..' ||
      segment.toLowerCase() === '.git'
    ) {
      return false;
    }
  }
  return true;
}

function indexDagNodesAndCheckPaths(
  nodes: readonly DagHazardNodeInput[],
  hazards: DagFileHazard[],
): Map<string, DagHazardNodeInput> {
  const nodeById = new Map<string, DagHazardNodeInput>();
  for (const node of nodes) {
    nodeById.set(node.id, node);
    for (const filePath of [...node.readFiles, ...node.writeFiles]) {
      if (!isSafeRepoRelativePath(filePath)) {
        hazards.push({
          kind: 'UNSAFE_PATH',
          nodeA: node.id,
          nodeB: null,
          filePath,
          description: `Node "${node.id}" declares unsafe non-repo-relative path "${filePath}".`,
        });
      }
    }
  }
  return nodeById;
}

function buildDagDependencyGraph(
  nodes: readonly DagHazardNodeInput[],
  nodeById: ReadonlyMap<string, DagHazardNodeInput>,
  hazards: DagFileHazard[],
): {
  readonly inDegree: Map<string, number>;
  readonly dependents: Map<string, string[]>;
} {
  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();
  for (const node of nodes) {
    inDegree.set(node.id, 0);
    dependents.set(node.id, []);
  }
  for (const node of nodes) {
    for (const depId of new Set(node.dependencies)) {
      if (!nodeById.has(depId)) {
        hazards.push({
          kind: 'UNKNOWN_DEPENDENCY',
          nodeA: node.id,
          nodeB: depId,
          filePath: null,
          description: `Node "${node.id}" depends on unknown node "${depId}".`,
        });
        continue;
      }
      inDegree.set(node.id, (inDegree.get(node.id) ?? 0) + 1);
      dependents.get(depId)?.push(node.id);
    }
  }
  return { inDegree, dependents };
}

function relaxFrontierDependents(
  settledId: string,
  inDegree: Map<string, number>,
  dependents: ReadonlyMap<string, readonly string[]>,
  nextFrontier: string[],
): void {
  for (const childId of dependents.get(settledId) ?? []) {
    const nextDeg = (inDegree.get(childId) ?? 1) - 1;
    inDegree.set(childId, nextDeg);
    if (nextDeg === 0) {
      nextFrontier.push(childId);
    }
  }
}

function partitionDagWaves(
  nodes: readonly DagHazardNodeInput[],
  inDegree: Map<string, number>,
  dependents: ReadonlyMap<string, readonly string[]>,
): {
  readonly waves: readonly (readonly string[])[];
  readonly cycleNodeIds: readonly string[];
} {
  const waves: string[][] = [];
  const placed = new Set<string>();
  let currentFrontier = nodes
    .map((n) => n.id)
    .filter((id) => (inDegree.get(id) ?? 0) === 0);

  while (currentFrontier.length > 0) {
    waves.push(currentFrontier);
    const nextFrontier: string[] = [];
    for (const settledId of currentFrontier) {
      placed.add(settledId);
      relaxFrontierDependents(settledId, inDegree, dependents, nextFrontier);
    }
    currentFrontier = nextFrontier;
  }
  const cycleNodeIds = nodes.map((n) => n.id).filter((id) => !placed.has(id));
  return { waves, cycleNodeIds };
}

function computeAncestorsByNode(
  nodes: readonly DagHazardNodeInput[],
  nodeById: ReadonlyMap<string, DagHazardNodeInput>,
): Map<string, Set<string>> {
  const ancestorsByNode = new Map<string, Set<string>>();
  const collectAncestors = (nodeId: string, stack: Set<string>): Set<string> => {
    const cached = ancestorsByNode.get(nodeId);
    if (cached !== undefined) return cached;
    const result = new Set<string>();
    if (stack.has(nodeId)) return result;
    stack.add(nodeId);
    const deps = nodeById.get(nodeId)?.dependencies ?? [];
    for (const depId of deps) {
      if (!nodeById.has(depId)) continue;
      result.add(depId);
      for (const transitive of collectAncestors(depId, stack)) {
        result.add(transitive);
      }
    }
    stack.delete(nodeId);
    ancestorsByNode.set(nodeId, result);
    return result;
  };
  for (const node of nodes) {
    collectAncestors(node.id, new Set<string>());
  }
  return ancestorsByNode;
}

function normalizeFileSet(files: readonly string[]): Set<string> {
  return new Set(files.map((f) => f.trim()).filter((f) => f.length > 0));
}

function appendPairwiseHazards(
  nodeA: DagHazardNodeInput,
  nodeB: DagHazardNodeInput,
  writesA: ReadonlySet<string>,
  readsA: ReadonlySet<string>,
  hazards: DagFileHazard[],
): void {
  const writesB = normalizeFileSet(nodeB.writeFiles);
  const readsB = normalizeFileSet(nodeB.readFiles);
  for (const file of writesA) {
    if (writesB.has(file)) {
      hazards.push({
        kind: 'WAW',
        nodeA: nodeA.id,
        nodeB: nodeB.id,
        filePath: file,
        description: `WAW hazard: unordered nodes "${nodeA.id}" and "${nodeB.id}" both write "${file}".`,
      });
    }
    if (readsB.has(file)) {
      hazards.push({
        kind: 'RAW',
        nodeA: nodeA.id,
        nodeB: nodeB.id,
        filePath: file,
        description: `RAW hazard: "${nodeA.id}" writes "${file}" concurrently with "${nodeB.id}" reading it.`,
      });
    }
  }
  for (const file of readsA) {
    if (writesB.has(file)) {
      hazards.push({
        kind: 'WAR',
        nodeA: nodeA.id,
        nodeB: nodeB.id,
        filePath: file,
        description: `WAR hazard: "${nodeA.id}" reads "${file}" concurrently with "${nodeB.id}" writing it.`,
      });
    }
  }
}

function collectPairwiseFileHazards(
  nodes: readonly DagHazardNodeInput[],
  ancestorsByNode: ReadonlyMap<string, ReadonlySet<string>>,
  hazards: DagFileHazard[],
): void {
  const areNodesOrdered = (idA: string, idB: string): boolean =>
    (ancestorsByNode.get(idA)?.has(idB) ?? false) ||
    (ancestorsByNode.get(idB)?.has(idA) ?? false);

  for (let i = 0; i < nodes.length; i += 1) {
    const nodeA = nodes[i];
    if (nodeA === undefined) continue;
    const writesA = normalizeFileSet(nodeA.writeFiles);
    const readsA = normalizeFileSet(nodeA.readFiles);
    for (let j = i + 1; j < nodes.length; j += 1) {
      const nodeB = nodes[j];
      if (nodeB === undefined || areNodesOrdered(nodeA.id, nodeB.id)) continue;
      appendPairwiseHazards(nodeA, nodeB, writesA, readsA, hazards);
    }
  }
}

/**
 * Validates Heterarchy topological DAG waves and file-scope hazards:
 * - `UNSAFE_PATH`: rejects absolute paths, `..` traversal, or `.git` writes
 * - `UNKNOWN_DEPENDENCY`: rejects dependencies on missing node IDs
 * - `CYCLE`: Kahn topological wave partition + cycle detection
 * - `WAW` (`write ∩ write`), `RAW` (`write ∩ read`), `WAR` (`read ∩ write`) across unordered/concurrent nodes
 */
export function validateDagFileHazards(
  nodes: readonly DagHazardNodeInput[],
): DagHazardValidationResult {
  const hazards: DagFileHazard[] = [];
  const nodeById = indexDagNodesAndCheckPaths(nodes, hazards);
  const { inDegree, dependents } = buildDagDependencyGraph(nodes, nodeById, hazards);
  const { waves, cycleNodeIds } = partitionDagWaves(nodes, inDegree, dependents);
  if (cycleNodeIds.length > 0) {
    hazards.push({
      kind: 'CYCLE',
      nodeA: cycleNodeIds[0] ?? 'cycle',
      nodeB: cycleNodeIds[1] ?? null,
      filePath: null,
      description: `Topological dependency cycle detected involving nodes: ${cycleNodeIds.join(' -> ')}.`,
    });
  }
  const ancestorsByNode = computeAncestorsByNode(nodes, nodeById);
  collectPairwiseFileHazards(nodes, ancestorsByNode, hazards);
  return {
    valid: hazards.length === 0,
    hazards,
    waves,
    cycleNodeIds,
  };
}
