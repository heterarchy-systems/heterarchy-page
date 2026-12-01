import type { SwarmRunView } from '../components/types/uiModels';

const OWNED_FILES_LINE_RE = /^(\*{0,2}OWNED_FILES\*{0,2}\s*:\s*)(.+)$/im;
const CODE_PATH_TOKEN_RE = /`([^`\r\n]+)`/g;

export interface RawWorkerBriefInput {
  readonly rosterName: string;
  readonly role: 'worker' | 'helper' | 'verifier';
  readonly model: string;
  readonly effect: string;
  readonly allowSubagents: boolean;
  readonly brief: string;
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitMarkdownCells(row: string): readonly string[] {
  const trimmed = row.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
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
    const headerIdx = cells.findIndex((cell) =>
      cell.toLowerCase().includes(lowerTarget),
    );
    if (activeColIdx < 0 && headerIdx >= 0) {
      activeColIdx = headerIdx;
      labelColIdx = headerIdx === 0 ? 1 : 0;
      continue;
    }
    if (activeColIdx >= 0 && activeColIdx < cells.length) {
      const value = cells[activeColIdx] ?? '';
      const rowLabel = cells[labelColIdx] ?? '';
      if (value.length > 0 && value !== '-' && value !== '—') {
        extracted.push(rowLabel.length > 0 ? `- [${rowLabel}] ${value}` : `- ${value}`);
      }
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
  const otherMatches = [...line.matchAll(otherWorkerRe)].map((m) =>
    m[0].replace(/^[^a-z0-9@]+/i, '').replace(/^@/, '').toLowerCase(),
  );
  return otherMatches.every((name) => name === rosterName.toLowerCase());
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
      const onlySelf = isDedicatedSelfOnlyReference(trimmed, targetRe, otherWorkerRe, rosterName);
      inDedicatedHeading = onlySelf;
      inDedicatedListItem = false;
      if (onlySelf) {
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
      const onlySelf = isDedicatedSelfOnlyReference(trimmed, targetRe, otherWorkerRe, rosterName);
      inDedicatedListItem = onlySelf;
      if (onlySelf || inDedicatedHeading) {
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
 * Counts the highest explicit `@worker-N` / `worker-N` ordinal (`1..12`) declared in prose.
 */
export function countExplicitWorkerSlicesInProse(prose: string): number {
  const matches = prose.matchAll(/(?:^|[^a-z0-9_-])@?worker-(\d{1,2})(?![a-z0-9_-])/gi);
  let highest = 0;
  for (const match of matches) {
    const parsed = Number.parseInt(match[1] ?? '0', 10);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 12 && parsed > highest) {
      highest = parsed;
    }
  }
  return highest;
}

/**
 * Extracts a dedicated, non-duplicated slice brief for `rosterName` (e.g. `worker-1`, `worker-2`)
 * from `@coordinator`'s Stage 1 Markdown prose/tables when a `swarm-recruit` fence was omitted
 * or when reconstructing Stage 2 retry slots.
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

function parseOwnedFilesList(brief: string): readonly string[] {
  const match = OWNED_FILES_LINE_RE.exec(brief);
  if (match === null) {
    return [];
  }
  const rawList = match[2] ?? '';
  const backticked = [...rawList.matchAll(CODE_PATH_TOKEN_RE)]
    .map((m) => (m[1] ?? '').trim())
    .filter((p) => p.length > 0);
  if (backticked.length > 0) {
    return backticked;
  }
  return rawList
    .split(',')
    .map((item) => item.trim().replace(/^`|`$/g, ''))
    .filter((item) => item.length > 0);
}

function normalizeBriefForComparison(brief: string, rosterName: string): string {
  const selfPattern = new RegExp(`@?${escapeRegExp(rosterName)}`, 'gi');
  return brief
    .replace(selfPattern, '@worker')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function deduplicateWorkerOwnedFiles(
  brief: string,
  claimedFiles: Set<string>,
): string {
  const files = parseOwnedFilesList(brief);
  if (files.length === 0) {
    return brief;
  }
  const exclusive = files.filter((file) => !claimedFiles.has(file));
  for (const file of exclusive) {
    claimedFiles.add(file);
  }
  if (exclusive.length === files.length || exclusive.length === 0) {
    for (const file of files) {
      claimedFiles.add(file);
    }
    return brief;
  }
  return brief.replace(
    OWNED_FILES_LINE_RE,
    `$1${exclusive.join(', ')}`,
  );
}

/**
 * Guarantees that multiple recruited `worker`/`helper` specs never share identical briefs
 * or overlapping `OWNED_FILES` declarations.
 */
export function enforceDisjointWorkerBriefs<T extends RawWorkerBriefInput>(
  members: readonly T[],
  coordinatorPlan: string,
): readonly T[] {
  const workers = members.filter((m) => m.role === 'worker' || m.role === 'helper');
  if (workers.length <= 1) {
    return members;
  }
  const claimedFiles = new Set<string>();
  const seenNormalizedBriefs = new Set<string>();
  let workerOrdinal = 0;

  return members.map((member) => {
    if (member.role !== 'worker' && member.role !== 'helper') {
      return member;
    }
    workerOrdinal += 1;
    const effectiveName =
      member.rosterName.trim().length > 0
        ? member.rosterName.trim()
        : `worker-${String(workerOrdinal)}`;
    const siblings = workers
      .map((w, idx) => (w.rosterName.trim().length > 0 ? w.rosterName.trim() : `worker-${String(idx + 1)}`))
      .filter((name) => name.toLowerCase() !== effectiveName.toLowerCase());

    let updatedBrief = deduplicateWorkerOwnedFiles(member.brief, claimedFiles);
    const normalized = normalizeBriefForComparison(updatedBrief, effectiveName);
    if (seenNormalizedBriefs.has(normalized)) {
      const extracted = extractDedicatedWorkerSliceFromProse(
        coordinatorPlan,
        effectiveName,
        siblings,
      );
      updatedBrief =
        extracted ??
        [
          `[EXCLUSIVE SLICE #${String(workerOrdinal)} OF ${String(workers.length)} FOR @${effectiveName}]`,
          `OUT_OF_SCOPE: Slices assigned to ${siblings.map((s) => `@${s}`).join(', ')} — do NOT duplicate their edits.`,
          '',
          updatedBrief,
        ].join('\n');
    }
    seenNormalizedBriefs.add(normalizeBriefForComparison(updatedBrief, effectiveName));
    return updatedBrief === member.brief ? member : { ...member, brief: updatedBrief };
  });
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
      if (!directBriefs.has(workerName)) {
        const siblings = workerNames.filter((n) => n !== workerName);
        const proseSlice = extractDedicatedWorkerSliceFromProse(
          coordinatorProse,
          workerName,
          siblings,
        );
        if (proseSlice !== null) {
          objectives.set(workerName, proseSlice);
        }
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
