import type { SwarmRunView } from '../components/types/uiModels';

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitMarkdownCells(row: string): readonly string[] {
  const trimmed = row.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function formatTableRowCell(cells: readonly string[], activeColIdx: number, labelColIdx: number): string | null {
  if (activeColIdx < 0 || activeColIdx >= cells.length) {
    return null;
  }
  const value = cells[activeColIdx] ?? '';
  if (value.length === 0 || value === '-' || value === '—') {
    return null;
  }
  const rowLabel = cells[labelColIdx] ?? '';
  return rowLabel.length > 0 ? `- [${rowLabel}] ${value}` : `- ${value}`;
}

function extractWorkerColumnCellsFromTables(
  lines: readonly string[],
  rosterName: string,
): readonly string[] {
  const extracted: string[] = [];
  const lowerTarget = rosterName.toLowerCase();
  let activeColIdx = -1;
  let labelColIdx = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed.startsWith('|') || !trimmed.includes('|')) {
      activeColIdx = -1;
      continue;
    }
    const cells = splitMarkdownCells(trimmed);
    if (cells.every((cell) => /^:?-+:?$/.test(cell))) {
      continue;
    }
    if (activeColIdx < 0) {
      const headerIdx = cells.findIndex((cell) => cell.toLowerCase().includes(lowerTarget));
      if (headerIdx >= 0) {
        activeColIdx = headerIdx;
        labelColIdx = headerIdx === 0 ? 1 : 0;
        continue;
      }
    }
    const formatted = formatTableRowCell(cells, activeColIdx, labelColIdx);
    if (formatted !== null) {
      extracted.push(formatted);
    }
  }
  return extracted;
}

function isDedicatedSelfOnlyReference(
  line: string,
  targetRe: RegExp,
  otherWorkerRe: RegExp,
  rosterName: string,
): boolean {
  if (!targetRe.test(line)) {
    return false;
  }
  const lowerRoster = rosterName.toLowerCase();
  const otherMatches = [...line.matchAll(otherWorkerRe)].map((m) =>
    m[0].replace(/^[^a-z0-9@]+/i, '').replace(/^@/, '').toLowerCase(),
  );
  return otherMatches.every((name) => name === lowerRoster);
}

function extractWorkerBulletsAndSections(
  lines: readonly string[],
  rosterName: string,
): readonly string[] {
  const targetRe = new RegExp(`(?:^|[^a-z0-9_-])@?${escapeRegExp(rosterName)}(?![a-z0-9_-])`, 'i');
  const otherWorkerRe = /(?:^|[^a-z0-9_-])@?worker-\d+(?![a-z0-9_-])/gi;
  const topLevelListItemRe = /^(?:\d+[.)]|[-*+])\s+/;
  const collected: string[] = [];
  let inDedicatedHeading = false;
  let inDedicatedListItem = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.length === 0) {
      continue;
    }
    if (/^#{1,4}\s+/.test(trimmed)) {
      inDedicatedHeading = isDedicatedSelfOnlyReference(trimmed, targetRe, otherWorkerRe, rosterName);
      inDedicatedListItem = false;
      if (inDedicatedHeading) {
        collected.push(trimmed);
      }
      continue;
    }
    if (trimmed.startsWith('|')) {
      inDedicatedListItem = false;
      continue;
    }
    const leadingIndent = rawLine.length - rawLine.trimStart().length;
    if (leadingIndent === 0 && topLevelListItemRe.test(trimmed)) {
      inDedicatedListItem = isDedicatedSelfOnlyReference(trimmed, targetRe, otherWorkerRe, rosterName);
      if (inDedicatedListItem || inDedicatedHeading) {
        collected.push(rawLine);
      }
      continue;
    }
    if (inDedicatedHeading || inDedicatedListItem || targetRe.test(trimmed)) {
      collected.push(rawLine);
    }
  }
  return collected;
}

/**
 * Extracts a dedicated, non-duplicated slice brief for `rosterName` (e.g. `worker-1`, `worker-2`)
 * from `@coordinator`'s Stage 1 Markdown prose/tables for DAG Studio inspection and display.
 */
export function extractDedicatedWorkerSliceFromProse(
  coordinatorProse: string,
  rosterName: string,
  siblingRosterNames: readonly string[],
): string | null {
  const trimmed = coordinatorProse.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const lines = trimmed.split(/\r?\n/);
  const tableItems = extractWorkerColumnCellsFromTables(lines, rosterName);
  const proseItems = extractWorkerBulletsAndSections(lines, rosterName);
  if (tableItems.length === 0 && proseItems.length === 0) {
    return null;
  }

  const sections: string[] = [
    `### Exclusive Assignment for @${rosterName}`,
    `- Execute ONLY the tasks and \`OWNED_FILES\` assigned to \`@${rosterName}\` below.`,
  ];
  if (siblingRosterNames.length > 0) {
    sections.push(
      `- OUT_OF_SCOPE: Do NOT implement or modify any slice or file assigned to ${siblingRosterNames.map((n) => `@${n}`).join(', ')}.`,
    );
  }
  if (tableItems.length > 0) {
    sections.push('', '#### Assigned Stage / Table Rows', ...tableItems);
  }
  if (proseItems.length > 0) {
    sections.push('', '#### Assigned Slice Specification & Files', ...proseItems);
  }
  return sections.join('\n');
}

export function buildIsolatedSlotObjectivesMap(params: {
  readonly swarm: SwarmRunView;
  readonly summaryObjectives: ReadonlyMap<string, string>;
  readonly directBriefs: ReadonlyMap<string, string>;
  readonly coordinatorProse: string;
}): ReadonlyMap<string, string> {
  const { swarm, summaryObjectives, directBriefs, coordinatorProse } = params;
  const objectives = new Map<string, string>(summaryObjectives);
  const workerNames = swarm.members
    .filter((m) => m.roleKind === 'WORKER' || m.roleKind === 'HELPER')
    .map((m) => m.rosterName);
  if (coordinatorProse.length > 0 && workerNames.length > 1) {
    for (const workerName of workerNames) {
      if (directBriefs.has(workerName)) {
        continue;
      }
      const siblings = workerNames.filter((n) => n !== workerName);
      const proseSlice = extractDedicatedWorkerSliceFromProse(coordinatorProse, workerName, siblings);
      if (proseSlice !== null) {
        objectives.set(workerName, proseSlice);
      }
    }
  }
  for (const [handle, fullBrief] of directBriefs.entries()) {
    objectives.set(handle, fullBrief);
  }
  return objectives;
}

export function resolveLinkedSwarmForDagStudio(params: {
  readonly projectedWaveDag: { readonly matchedSwarm: SwarmRunView | null } | null;
  readonly activeDagRunId: string | null;
  readonly swarmRun: SwarmRunView | null;
  readonly swarmHistory: readonly SwarmRunView[];
}): SwarmRunView | null {
  if (
    params.projectedWaveDag?.matchedSwarm !== null &&
    params.projectedWaveDag?.matchedSwarm !== undefined
  ) {
    return params.projectedWaveDag.matchedSwarm;
  }
  const rawId = params.activeDagRunId;
  if (rawId === null) {
    return null;
  }
  const swarmId = rawId.startsWith('swarm-dag-') ? rawId.slice('swarm-dag-'.length) : rawId;
  return (
    params.swarmHistory.find((r) => r.swarmRunId === swarmId) ??
    (params.swarmRun?.swarmRunId === swarmId ? params.swarmRun : null)
  );
}
