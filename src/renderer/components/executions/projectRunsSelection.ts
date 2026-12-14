import { parseDagRunId, parseDagRunRevision, parseWorkspaceId } from '../../../shared/ids';
import type { DagBlueprintDraftItem, DagRun } from '../../api/types';
import type { DagRunView } from '../types/uiModels';

export const RUN_LIST_LIMIT = 128;
export const RUN_LIST_GROUPS = ['active', 'review', 'finished'] as const;
export type RunListGroup = (typeof RUN_LIST_GROUPS)[number];

export function groupOfRun(run: DagRun): RunListGroup {
  if (run.state === 'HUMAN_REVIEW' || run.state === 'CANDIDATE_READY') return 'review';
  return run.state === 'SETTLED' || run.state === 'ABORTED' ? 'finished' : 'active';
}

export function formatRunTimestamp(ms: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'medium' }).format(ms);
}

function synthesizeRunFromCachedView(cached: DagRunView): DagRun | undefined {
  try {
    return {
      dagRunId: parseDagRunId(cached.dagRunId),
      workspaceId: parseWorkspaceId(cached.workspaceId),
      title: cached.title,
      state: cached.state,
      maxMembers: cached.maxMembers ?? Math.max(4, cached.members.length),
      maxSpawnDepth: cached.maxSpawnDepth ?? 1,
      maxTotalTurns: cached.maxTotalTurns,
      totalTurnsUsed: cached.totalTurnsUsed,
      requiredVerifierQuorum: cached.requiredVerifierQuorum,
      baselineCommitOid: '',
      baselineTreeBlake3Hex: '',
      convergedCommitOid: cached.convergedCommitOid,
      convergedTreeBlake3Hex: cached.convergedTreeBlake3Hex,
      convergedDiffDigestHex: cached.convergedDiffDigestHex,
      settlementRequestId: null,
      revision: parseDagRunRevision(1),
      createdAtMs: cached.timestampMs ?? 0,
      updatedAtMs: cached.endedAtMs ?? cached.timestampMs ?? 0,
      replayed: false,
    };
  } catch {
    return undefined;
  }
}

function pickPrimaryRun(runs: readonly DagRun[], preferredId: string | null): DagRun | undefined {
  if (preferredId !== null) {
    const exact = runs.find((run) => run.dagRunId === preferredId);
    if (exact !== undefined) return exact;
  }
  return (
    runs.find((run) => groupOfRun(run) === 'active') ??
    runs.find((run) => groupOfRun(run) === 'review') ??
    runs[0]
  );
}

function findScopedCachedRun(
  history: readonly DagRunView[] | undefined,
  runId: string | null | undefined,
  workspaceId: string,
): DagRunView | undefined {
  if (history === undefined || runId === null || runId === undefined) return undefined;
  return history.find((r) => r.dagRunId === runId && r.workspaceId === workspaceId);
}

export function resolveRunsSelection(params: {
  readonly runs: readonly DagRun[];
  readonly workspaceId: string;
  readonly preferredId: string | null;
  readonly blueprintDrafts: readonly DagBlueprintDraftItem[] | undefined;
  readonly selectedBlueprintId: string | null | undefined;
  readonly dagRunHistory: readonly DagRunView[] | undefined;
}): {
  readonly selected: DagRun | undefined;
  readonly selectedBlueprint: DagBlueprintDraftItem | null;
  readonly cachedRun: DagRunView | undefined;
} {
  const { runs, workspaceId, preferredId, blueprintDrafts, selectedBlueprintId, dagRunHistory } = params;
  const selectedBlueprint = blueprintDrafts?.find((b) => b.id === selectedBlueprintId) ?? null;
  const primary = pickPrimaryRun(runs, preferredId);
  const fallbackCached =
    primary === undefined ? findScopedCachedRun(dagRunHistory, preferredId, workspaceId) : undefined;
  const selected =
    primary ?? (fallbackCached !== undefined ? synthesizeRunFromCachedView(fallbackCached) : undefined);
  const cachedRun = findScopedCachedRun(dagRunHistory, selected?.dagRunId, workspaceId);
  return { selected, selectedBlueprint, cachedRun };
}
