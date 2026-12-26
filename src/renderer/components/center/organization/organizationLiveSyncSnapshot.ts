import {
  isDagRunInProgressState,
  isDagRunOpenState,
} from '../../../../shared/executionContracts';
import type { WorkspaceId } from '../../../../shared/ids';
import type { NativeOrganizationLedger } from '../../../api/nativeOrganizationTypes';
import type {
  OrganizationCollabInspection,
  OrganizationCollabSession,
} from '../../../api/organizationCollabTypes';
import {
  fetchDagRunConvergenceLive,
  fetchDagRunEventsLive,
  fetchDagRunInspectionLive,
  fetchOrganizationCollaborationDetailLive,
  fetchOrganizationCollaborationsLive,
  fetchWorkspaceDagRunsLive,
} from '../../../api/organizationControlClient';
import type { DagRun, EdgeDispatchedPromptReceipt } from '../../../api/types';
import type { AgentProfileView } from '../../types/uiModels';
import {
  buildOrganizationUnitIndex,
  compareRunsNewestFirst,
  isBundleActivelyRunning,
  isOpenTaskBundle,
  isRunRelevantToOrganization,
} from './organizationActivityHelpers';
import {
  pickCollabSessionToInspect,
  selectRunsToInspectWithCollab,
} from './organizationCollabHydration';
import { isCollabSessionInProgress } from './organizationCollabPacketProjection';
import {
  buildOrganizationLiveProjection,
  type InspectedOrganizationRunBundle,
} from './organizationCollaborationModel';
import type {
  OrganizationCollaborationGraph,
  TeamFolderActivityProjection,
} from './organizationViewContracts';

const LIVE_RUN_LIST_LIMIT = 12;
const LIVE_MAX_INSPECTED_RUNS = 4;
const LIVE_EVENT_LIMIT = 128;
const LIVE_COLLAB_LIMIT = 10;
const MAX_CACHED_BUNDLES = 24;

export interface LiveSyncScope {
  readonly workspaceId: WorkspaceId;
  readonly organizationId: string;
  readonly scopeKey: string;
}

export interface LiveSyncSnapshot {
  readonly scopeKey: string;
  readonly inspectedRuns: readonly InspectedOrganizationRunBundle[];
  readonly collabSessions: readonly OrganizationCollabSession[];
  readonly activeCollabInspection: OrganizationCollabInspection | null;
  readonly allCollabChildRunIds: ReadonlySet<string>;
  readonly lastSyncedAtMs: number;
}

function putBoundedBundle(
  cache: Map<string, InspectedOrganizationRunBundle>,
  key: string,
  value: InspectedOrganizationRunBundle,
): void {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, value);
  while (cache.size > MAX_CACHED_BUNDLES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

function mergeDagRunsByFreshness(
  liveRuns: readonly DagRun[],
  parentRuns: readonly DagRun[] | undefined,
): readonly DagRun[] {
  if (parentRuns === undefined || parentRuns.length === 0) return liveRuns;
  const byId = new Map<string, DagRun>();
  for (const run of parentRuns) byId.set(run.dagRunId, run);
  for (const run of liveRuns) {
    const existing = byId.get(run.dagRunId);
    if (
      existing === undefined ||
      run.revision > existing.revision ||
      run.updatedAtMs >= existing.updatedAtMs
    ) {
      byId.set(run.dagRunId, run);
    }
  }
  return Array.from(byId.values());
}

function resolvePromptReceipts(
  convergenceReceipts: readonly EdgeDispatchedPromptReceipt[] | undefined,
  inspectionReceipts: readonly EdgeDispatchedPromptReceipt[] | undefined,
): readonly EdgeDispatchedPromptReceipt[] {
  if (convergenceReceipts !== undefined && convergenceReceipts.length > 0) {
    return convergenceReceipts;
  }
  return inspectionReceipts ?? [];
}

async function inspectRunBundleLive(params: {
  readonly gatewayUrl: string;
  readonly workspaceId: WorkspaceId;
  readonly run: DagRun;
  readonly cache: Map<string, InspectedOrganizationRunBundle>;
  readonly signal: AbortSignal;
  readonly fetchImpl?: typeof fetch | undefined;
}): Promise<InspectedOrganizationRunBundle> {
  const { gatewayUrl, workspaceId, run, cache, signal, fetchImpl } = params;
  const cacheKey = `${workspaceId}:${run.dagRunId}:${String(run.revision)}`;
  const cached = cache.get(cacheKey);
  if (cached !== undefined && !isDagRunOpenState(run.state)) return cached;

  const reqOpts = { signal, ...(fetchImpl !== undefined ? { fetchImpl } : {}) };
  const [inspection, eventsPage] = await Promise.all([
    fetchDagRunInspectionLive(gatewayUrl, workspaceId, run.dagRunId, reqOpts).catch(() => null),
    fetchDagRunEventsLive(gatewayUrl, workspaceId, run.dagRunId, LIVE_EVENT_LIMIT, reqOpts).catch(
      () => null,
    ),
  ]);
  const effectiveRun = inspection !== null ? inspection.run : run;
  const needConvergence =
    (inspection?.promptReceipts?.length ?? 0) === 0 || isDagRunOpenState(effectiveRun.state);
  const convergence = needConvergence
    ? await fetchDagRunConvergenceLive(gatewayUrl, workspaceId, run.dagRunId, reqOpts).catch(
        () => null,
      )
    : null;

  const bundle: InspectedOrganizationRunBundle = {
    run: effectiveRun,
    inspection,
    events: eventsPage !== null ? eventsPage.events : [],
    promptReceipts: resolvePromptReceipts(convergence?.promptReceipts, inspection?.promptReceipts),
  };
  if (!isDagRunOpenState(effectiveRun.state) && inspection !== null) {
    putBoundedBundle(cache, cacheKey, bundle);
  }
  return bundle;
}

export async function fetchLiveOrganizationSnapshot(params: {
  readonly gatewayUrl: string;
  readonly scope: LiveSyncScope;
  readonly selectedRunId: string | null;
  readonly parentDagRuns: readonly DagRun[] | undefined;
  readonly evictedTeamIds: ReadonlySet<string>;
  readonly cache: Map<string, InspectedOrganizationRunBundle>;
  readonly signal: AbortSignal;
  readonly fetchImpl?: typeof fetch | undefined;
}): Promise<LiveSyncSnapshot> {
  const {
    gatewayUrl,
    scope,
    selectedRunId,
    parentDagRuns,
    evictedTeamIds,
    cache,
    signal,
    fetchImpl,
  } = params;
  const reqOpts = { signal, ...(fetchImpl !== undefined ? { fetchImpl } : {}) };
  const [rawRuns, collabList] = await Promise.all([
    fetchWorkspaceDagRunsLive(gatewayUrl, scope.workspaceId, LIVE_RUN_LIST_LIMIT, reqOpts),
    fetchOrganizationCollaborationsLive(
      gatewayUrl,
      scope.organizationId,
      LIVE_COLLAB_LIMIT,
      reqOpts,
    ).catch(() => null),
  ]);

  const collabSessions = collabList !== null ? collabList.sessions : [];
  const pickedCollab = pickCollabSessionToInspect(collabSessions, selectedRunId);
  const collabInspections = await Promise.all(
    collabSessions.map((session) =>
      fetchOrganizationCollaborationDetailLive(
        gatewayUrl,
        scope.organizationId,
        session.collabSessionId,
        reqOpts,
      ).catch(() => null),
    ),
  );
  const allCollabChildRunIds = new Set<string>();
  let activeCollabInspection: OrganizationCollabInspection | null = null;
  for (let i = 0; i < collabSessions.length; i += 1) {
    const inspected = collabInspections[i] ?? null;
    if (inspected === null) continue;
    for (const teamRun of inspected.teamRuns) {
      allCollabChildRunIds.add(teamRun.dagRunId);
    }
    if (pickedCollab !== null && collabSessions[i]?.collabSessionId === pickedCollab.collabSessionId) {
      activeCollabInspection = inspected;
    }
  }

  const mergedRuns = mergeDagRunsByFreshness(rawRuns, parentDagRuns).filter(
    (run) => run.teamId === null || run.teamId === undefined || !evictedTeamIds.has(run.teamId),
  );
  const runsToInspect = selectRunsToInspectWithCollab(
    mergedRuns,
    scope.organizationId,
    selectedRunId,
    activeCollabInspection,
    LIVE_MAX_INSPECTED_RUNS,
  );
  const inspectedRuns = await Promise.all(
    runsToInspect.map((run) =>
      inspectRunBundleLive({
        gatewayUrl,
        workspaceId: scope.workspaceId,
        run,
        cache,
        signal,
        fetchImpl,
      }),
    ),
  );
  return {
    scopeKey: scope.scopeKey,
    inspectedRuns,
    collabSessions,
    activeCollabInspection,
    allCollabChildRunIds,
    lastSyncedAtMs: Date.now(),
  };
}

export function hasSnapshotActiveWork(snapshot: LiveSyncSnapshot | null): boolean {
  if (snapshot === null) return false;
  if (
    snapshot.inspectedRuns.some(
      (bundle) => isDagRunInProgressState(bundle.run.state) || isBundleActivelyRunning(bundle),
    )
  ) {
    return true;
  }
  return (
    snapshot.activeCollabInspection !== null &&
    isCollabSessionInProgress(snapshot.activeCollabInspection.session.state)
  );
}

function resolveAutoRunId(
  ledger: NativeOrganizationLedger,
  profiles: readonly AgentProfileView[],
  snapshot: LiveSyncSnapshot,
): string | null {
  if (
    snapshot.activeCollabInspection !== null &&
    snapshot.activeCollabInspection.session.state !== 'ABORTED'
  ) {
    return snapshot.activeCollabInspection.session.collabSessionId;
  }
  const index = buildOrganizationUnitIndex(ledger, profiles);
  const relevant = snapshot.inspectedRuns
    .filter((bundle) => bundle.run.state !== 'ABORTED' && isRunRelevantToOrganization(bundle, index))
    .sort(compareRunsNewestFirst);
  const openRun = relevant.find((bundle) => isOpenTaskBundle(bundle));
  return openRun?.run.dagRunId ?? relevant[0]?.run.dagRunId ?? null;
}

function preserveParentStreamAndMission(
  liveTeamsById: ReadonlyMap<string, TeamFolderActivityProjection>,
  parentTeamsById: ReadonlyMap<string, TeamFolderActivityProjection> | undefined,
): ReadonlyMap<string, TeamFolderActivityProjection> {
  if (parentTeamsById === undefined) return liveTeamsById;
  const merged = new Map<string, TeamFolderActivityProjection>();
  for (const [teamId, liveTeam] of liveTeamsById.entries()) {
    const parentTeam = parentTeamsById.get(teamId);
    if (parentTeam === undefined) {
      merged.set(teamId, liveTeam);
      continue;
    }
    const parentStreams = new Map(
      parentTeam.members
        .filter((m) => m.liveStreamText !== null)
        .map((m) => [m.participationId, m.liveStreamText]),
    );
    const sameRun =
      parentTeam.currentTask?.dagRunId === liveTeam.currentTask?.dagRunId &&
      parentStreams.size > 0;
    const members = sameRun
      ? liveTeam.members.map((member) => {
          const fallbackStream = parentStreams.get(member.participationId) ?? null;
          return member.liveStreamText === null && fallbackStream !== null
            ? { ...member, liveStreamText: fallbackStream }
            : member;
        })
      : liveTeam.members;
    merged.set(teamId, {
      ...liveTeam,
      activeMission: liveTeam.activeMission ?? parentTeam.activeMission,
      members,
    });
  }
  return merged;
}

function applyTeamEviction(
  teamsById: ReadonlyMap<string, TeamFolderActivityProjection>,
  graph: OrganizationCollaborationGraph,
  evictedTeamIds: ReadonlySet<string>,
): {
  readonly teamsById: ReadonlyMap<string, TeamFolderActivityProjection>;
  readonly graph: OrganizationCollaborationGraph;
} {
  if (evictedTeamIds.size === 0) return { teamsById, graph };
  const nextTeams = new Map<string, TeamFolderActivityProjection>();
  for (const [teamId, activity] of teamsById.entries()) {
    if (!evictedTeamIds.has(teamId)) nextTeams.set(teamId, activity);
  }
  const units = graph.units.filter(
    (unit) => unit.teamId === null || !evictedTeamIds.has(unit.teamId),
  );
  const validUnitIds = new Set(units.map((unit) => unit.unitId));
  const edges = graph.edges.filter(
    (edge) => validUnitIds.has(edge.fromUnitId) && validUnitIds.has(edge.toUnitId),
  );
  const exchanges = graph.exchanges.filter(
    (ex) => validUnitIds.has(ex.fromUnitId) && validUnitIds.has(ex.toUnitId),
  );
  return {
    teamsById: nextTeams,
    graph: { ...graph, units, edges, exchanges },
  };
}

export function computeEffectiveProjection(params: {
  readonly scopedSnapshot: LiveSyncSnapshot | null;
  readonly selectedRunId: string | null;
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly parentTeamsActivityById:
    | ReadonlyMap<string, TeamFolderActivityProjection>
    | undefined;
  readonly parentCollaborationGraph: OrganizationCollaborationGraph | undefined;
  readonly parentDagRuns: readonly DagRun[] | undefined;
  readonly evictedTeamIds: ReadonlySet<string>;
}): {
  readonly teamsById: ReadonlyMap<string, TeamFolderActivityProjection>;
  readonly graph: OrganizationCollaborationGraph;
} {
  const {
    scopedSnapshot,
    selectedRunId,
    ledger,
    profiles,
    parentTeamsActivityById,
    parentCollaborationGraph,
    parentDagRuns,
    evictedTeamIds,
  } = params;
  if (scopedSnapshot !== null) {
    const effectiveRunId = selectedRunId ?? resolveAutoRunId(ledger, profiles, scopedSnapshot);
    const projected = buildOrganizationLiveProjection({
      ledger,
      profiles,
      inspectedRuns: scopedSnapshot.inspectedRuns,
      collabSessions: scopedSnapshot.collabSessions,
      activeCollabInspection: scopedSnapshot.activeCollabInspection,
      allCollabChildRunIds: scopedSnapshot.allCollabChildRunIds,
      selectedRunId: effectiveRunId,
    });
    const mergedTeams = preserveParentStreamAndMission(
      projected.teamsById,
      parentTeamsActivityById,
    );
    return applyTeamEviction(mergedTeams, projected.collaborationGraph, evictedTeamIds);
  }

  if (parentTeamsActivityById !== undefined && parentCollaborationGraph !== undefined) {
    return applyTeamEviction(parentTeamsActivityById, parentCollaborationGraph, evictedTeamIds);
  }

  const fallbackRuns: readonly InspectedOrganizationRunBundle[] = (parentDagRuns ?? [])
    .filter((r) => r.teamId === null || r.teamId === undefined || !evictedTeamIds.has(r.teamId))
    .map((run) => ({ run, inspection: null, events: [], promptReceipts: [] }));
  const fallback = buildOrganizationLiveProjection({
    ledger,
    profiles,
    inspectedRuns: fallbackRuns,
    selectedRunId,
  });
  return applyTeamEviction(
    parentTeamsActivityById ?? fallback.teamsById,
    parentCollaborationGraph ?? fallback.collaborationGraph,
    evictedTeamIds,
  );
}
