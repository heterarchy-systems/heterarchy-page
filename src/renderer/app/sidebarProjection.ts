import type { DiscussionSessionSnapshot } from '../components/center/DiscussionRoom';
import type { DraftThreadTurn } from '../components/center/scheduledNavigation';
import type { ProjectWorkspaceView, ThreadSummary } from '../components/types/uiModels';
import type { WorkspaceRecord } from './appContracts';
import {
  discussionSnapshotToThreadSummary,
  draftTurnToThreadSummary,
} from './discussionSnapshotMappers';
import { discussionBelongsToWorkspace } from './workspaceRecordMappers';

export function collectMatchedDiscussionSessionIds(
  workspaces: readonly WorkspaceRecord[],
  discussionSessions: readonly DiscussionSessionSnapshot[],
  listedWorkspaceIdSet: ReadonlySet<string>,
): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const w of workspaces) {
    for (const s of discussionSessions) {
      if (discussionBelongsToWorkspace(s, w, listedWorkspaceIdSet)) {
        ids.add(s.sessionId);
      }
    }
  }
  return ids;
}

export function collectLocalDagRunIds(draftThreads: readonly DraftThreadTurn[]): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const d of draftThreads) {
    if (d.dagRunId !== undefined && d.dagRunId !== null && d.dagRunId.length > 0) {
      ids.add(d.dagRunId);
    }
  }
  return ids;
}

function indexExecutionThreadsByDagRun(
  wsThreads: readonly ThreadSummary[],
): ReadonlyMap<string, ThreadSummary> {
  const byRunId = new Map<string, ThreadSummary>();
  for (const t of wsThreads) {
    if (t.kind === 'execution' && t.dagRunId !== null && !byRunId.has(t.dagRunId)) {
      byRunId.set(t.dagRunId, t);
    }
  }
  return byRunId;
}

function shouldKeepWorkspaceThreadInProject(params: {
  readonly thread: ThreadSummary;
  readonly allLocalDagRunIds: ReadonlySet<string>;
  readonly discussionIdsInProject: ReadonlySet<string>;
  readonly discussionSessions: readonly DiscussionSessionSnapshot[];
  readonly matchedDiscussionSessionIds: ReadonlySet<string>;
}): boolean {
  const { thread } = params;
  if (
    thread.kind === 'execution' &&
    thread.dagRunId !== null &&
    params.allLocalDagRunIds.has(thread.dagRunId)
  ) {
    return false;
  }
  if (
    thread.kind === 'execution' &&
    thread.parentThreadId !== undefined &&
    !params.discussionIdsInProject.has(thread.parentThreadId)
  ) {
    const belongsToUnscopedDiscussion = params.discussionSessions.some(
      (s) =>
        s.sessionId === thread.parentThreadId &&
        !params.matchedDiscussionSessionIds.has(s.sessionId),
    );
    if (belongsToUnscopedDiscussion) {
      return false;
    }
  }
  return true;
}

function buildSingleProjectWorkspaceView(params: {
  readonly workspace: WorkspaceRecord;
  readonly threadsByWorkspace: ReadonlyMap<string, readonly ThreadSummary[]>;
  readonly discussionSessions: readonly DiscussionSessionSnapshot[];
  readonly draftThreads: readonly DraftThreadTurn[];
  readonly listedWorkspaceIdSet: ReadonlySet<string>;
  readonly allLocalDagRunIds: ReadonlySet<string>;
  readonly matchedDiscussionSessionIds: ReadonlySet<string>;
  readonly activeThreadId: string | null;
}): ProjectWorkspaceView {
  const { workspace: w } = params;
  const wsThreads = params.threadsByWorkspace.get(w.workspaceId) ?? [];
  const wsThreadByDagRunId = indexExecutionThreadsByDagRun(wsThreads);
  const discussionThreads: ThreadSummary[] = params.discussionSessions
    .filter((s) => discussionBelongsToWorkspace(s, w, params.listedWorkspaceIdSet))
    .map((s) => discussionSnapshotToThreadSummary(s, w.workspaceId));
  const discussionIdsInProject = new Set(discussionThreads.map((t) => t.id));
  const localThreads: ThreadSummary[] = params.draftThreads
    .filter((d) => d.workspaceId === w.workspaceId)
    .map((d) => {
      const matchedWs =
        d.dagRunId !== undefined && d.dagRunId !== null
          ? wsThreadByDagRunId.get(d.dagRunId)
          : undefined;
      const preserveId =
        matchedWs !== undefined && params.activeThreadId === matchedWs.id
          ? matchedWs.id
          : undefined;
      return draftTurnToThreadSummary(d, w.workspaceId, matchedWs, preserveId);
    });
  const dedupedWsThreads = wsThreads.filter((thread) =>
    shouldKeepWorkspaceThreadInProject({
      thread,
      allLocalDagRunIds: params.allLocalDagRunIds,
      discussionIdsInProject,
      discussionSessions: params.discussionSessions,
      matchedDiscussionSessionIds: params.matchedDiscussionSessionIds,
    }),
  );
  return {
    workspaceId: w.workspaceId,
    locationId: w.scope?.locator.location_id ?? null,
    displayName: w.displayName,
    locator: w.locator,
    workspaceRevision: w.scope?.workspace_revision ?? 0,
    locationRevision: w.scope?.locator.expected_revision ?? 0,
    isLocalDraft: w.isLocalDraft,
    threads: [...discussionThreads, ...localThreads, ...dedupedWsThreads],
  };
}

export function buildProjectWorkspaceViews(params: {
  readonly workspaces: readonly WorkspaceRecord[];
  readonly threadsByWorkspace: ReadonlyMap<string, readonly ThreadSummary[]>;
  readonly discussionSessions: readonly DiscussionSessionSnapshot[];
  readonly draftThreads: readonly DraftThreadTurn[];
  readonly listedWorkspaceIdSet: ReadonlySet<string>;
  readonly allLocalDagRunIds: ReadonlySet<string>;
  readonly matchedDiscussionSessionIds: ReadonlySet<string>;
  readonly activeThreadId: string | null;
}): readonly ProjectWorkspaceView[] {
  return params.workspaces.map((workspace) =>
    buildSingleProjectWorkspaceView({ ...params, workspace }),
  );
}

function collectUnscopedExecutionChildren(params: {
  readonly threadsByWorkspace: ReadonlyMap<string, readonly ThreadSummary[]>;
  readonly allLocalDagRunIds: ReadonlySet<string>;
  readonly discussionSessions: readonly DiscussionSessionSnapshot[];
  readonly matchedDiscussionSessionIds: ReadonlySet<string>;
}): readonly ThreadSummary[] {
  const children: ThreadSummary[] = [];
  for (const list of params.threadsByWorkspace.values()) {
    for (const t of list) {
      if (
        t.kind !== 'execution' ||
        t.parentThreadId === undefined ||
        (t.dagRunId !== null && params.allLocalDagRunIds.has(t.dagRunId))
      ) {
        continue;
      }
      const hasUnscopedParent = params.discussionSessions.some(
        (s) => s.sessionId === t.parentThreadId && !params.matchedDiscussionSessionIds.has(s.sessionId),
      );
      if (hasUnscopedParent) {
        children.push(t);
      }
    }
  }
  return children;
}

export function buildRecentThreadSummaries(params: {
  readonly unscopedDiscussionSummaries: readonly ThreadSummary[];
  readonly unscopedDraftSummaries: readonly ThreadSummary[];
  readonly threadsByWorkspace: ReadonlyMap<string, readonly ThreadSummary[]>;
  readonly allLocalDagRunIds: ReadonlySet<string>;
  readonly discussionSessions: readonly DiscussionSessionSnapshot[];
  readonly draftThreads: readonly DraftThreadTurn[];
  readonly listedProjectIds: ReadonlySet<string>;
  readonly matchedDiscussionSessionIds: ReadonlySet<string>;
}): readonly ThreadSummary[] {
  const unscopedExecutionChildren = collectUnscopedExecutionChildren(params);
  const orphanDiscussions = params.discussionSessions
    .filter(
      (s) =>
        s.workspaceId !== null &&
        s.workspaceId.length > 0 &&
        !params.listedProjectIds.has(s.workspaceId) &&
        !params.matchedDiscussionSessionIds.has(s.sessionId),
    )
    .map((s): ThreadSummary => discussionSnapshotToThreadSummary(s));
  const orphanDrafts = params.draftThreads
    .filter(
      (d) =>
        d.workspaceId !== null &&
        d.workspaceId.length > 0 &&
        !params.listedProjectIds.has(d.workspaceId),
    )
    .map((d): ThreadSummary => draftTurnToThreadSummary(d, d.workspaceId ?? ''));

  return [
    ...params.unscopedDiscussionSummaries,
    ...params.unscopedDraftSummaries,
    ...unscopedExecutionChildren,
    ...orphanDiscussions,
    ...orphanDrafts,
  ].slice(0, 8);
}
