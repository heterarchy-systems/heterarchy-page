import { WireDecodeError } from '../../shared/decode';
import type { DagRunId, WorkspaceId } from '../../shared/ids';
import type { DagRun, DagRunEventsPage, DagRunInspection } from './types';

export function scopedRunList(runs: readonly DagRun[], workspaceId: WorkspaceId): readonly DagRun[] {
  const seen = new Set<DagRunId>();
  for (const run of runs) {
    if (run.workspaceId !== workspaceId || seen.has(run.dagRunId)) {
      throw new WireDecodeError('dagRun.runs', 'unexpected workspace or duplicate run');
    }
    seen.add(run.dagRunId);
  }
  return runs;
}

function matchesRun(
  entry: Pick<DagRun, 'workspaceId' | 'dagRunId'>,
  workspaceId: WorkspaceId,
  dagRunId: DagRunId,
): boolean {
  return entry.workspaceId === workspaceId && entry.dagRunId === dagRunId;
}

export function scopedInspection(data: DagRunInspection, workspaceId: WorkspaceId, runId: DagRunId): DagRunInspection {
  if (
    !matchesRun(data.run, workspaceId, runId) ||
    data.members.some((member) => !matchesRun(member, workspaceId, runId)) ||
    (data.verificationPanel !== null && !matchesRun(data.verificationPanel, workspaceId, runId)) ||
    data.verdicts.some((verdict) => verdict.dagRunId !== runId)
  ) {
    throw new WireDecodeError('dagRun.inspection', 'unexpected run or workspace');
  }
  return data;
}

export function scopedEvents(page: DagRunEventsPage, workspaceId: WorkspaceId, runId: DagRunId): DagRunEventsPage {
  if (page.events.some((event) => !matchesRun(event, workspaceId, runId))) {
    throw new WireDecodeError('dagRun.events', 'unexpected run or workspace');
  }
  return page;
}
