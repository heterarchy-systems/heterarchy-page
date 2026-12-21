import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  isDagRunInProgressState,
  isDagRunOpenState,
} from '../../../../shared/executionContracts';
import type { WorkspaceId } from '../../../../shared/ids';
import { DEFAULT_GATEWAY_URL } from '../../../../shared/ipc';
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
  resolveOrganizationGatewayBaseUrl,
  stopEntireOrganization,
  stopOrganizationTeam,
} from '../../../api/organizationControlClient';
import { tryParseWorkspaceId } from '../../../api/snapshotOutputHelpers';
import type { DagRun, EdgeDispatchedPromptReceipt, ScheduledJobItem } from '../../../api/types';
import type { AgentProfileView } from '../../types/uiModels';
import { describeOrganizationError, isRetiredTeam } from '../organizationLedgerUi';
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
  TeamActiveTaskSummary,
  TeamFolderActivityProjection,
} from './organizationViewContracts';

const LIVE_RUN_LIST_LIMIT = 12;
const LIVE_MAX_INSPECTED_RUNS = 4;
const LIVE_EVENT_LIMIT = 128;
const LIVE_COLLAB_LIMIT = 10;
const ACTIVE_POLL_INTERVAL_MS = 1_500;
const IDLE_POLL_INTERVAL_MS = 4_000;
const ACTIVE_SSE_FALLBACK_POLL_INTERVAL_MS = 3_000;
const IDLE_SSE_FALLBACK_POLL_INTERVAL_MS = 8_000;
const SSE_DEBOUNCE_MS = 250;
const MAX_CACHED_BUNDLES = 24;

export interface OrganizationStopFeedback {
  readonly tone: 'success' | 'error';
  readonly message: string;
}

export interface OrganizationStopController {
  readonly stoppingTeamId: string | null;
  readonly stopAllOpen: boolean;
  readonly stopAllBusy: boolean;
  readonly stopAllError: string | null;
  readonly feedback: OrganizationStopFeedback | null;
  readonly requestStopTeam: (teamId: string) => void;
  readonly openStopAll: () => void;
  readonly closeStopAll: () => void;
  readonly confirmStopAll: () => void;
  readonly dismissFeedback: () => void;
}

export interface UseOrganizationLiveSyncParams {
  readonly ledger: NativeOrganizationLedger;
  readonly profiles: readonly AgentProfileView[];
  readonly gatewayUrl?: string | undefined;
  readonly online?: boolean | undefined;
  readonly enabled?: boolean | undefined;
  readonly selectedRunId?: string | null | undefined;
  readonly parentDagRuns?: readonly DagRun[] | undefined;
  readonly parentTeamsActivityById?:
    | ReadonlyMap<string, TeamFolderActivityProjection>
    | undefined;
  readonly parentCollaborationGraph?: OrganizationCollaborationGraph | undefined;
  readonly fetchImpl?: typeof fetch | undefined;
}

export interface OrganizationLiveSyncResult {
  readonly teamsById: ReadonlyMap<string, TeamFolderActivityProjection>;
  readonly collaborationGraph: OrganizationCollaborationGraph;
  readonly hasLiveRun: boolean;
  readonly liveSyncActive: boolean;
  readonly sseConnected: boolean;
  readonly lastSyncedAtMs: number | null;
  readonly refreshNow: () => void;
  readonly evictTeam: (teamId: string) => void;
}

interface LiveSyncScope {
  readonly workspaceId: WorkspaceId;
  readonly organizationId: string;
  readonly scopeKey: string;
}

interface LiveSyncSnapshot {
  readonly scopeKey: string;
  readonly inspectedRuns: readonly InspectedOrganizationRunBundle[];
  readonly collabSessions: readonly OrganizationCollabSession[];
  readonly activeCollabInspection: OrganizationCollabInspection | null;
  readonly lastSyncedAtMs: number;
}

/** True when a team has any open/in-flight DAG run (`ACTIVE`, `CONVERGING`, `REPLAN_REQUESTED`, `HUMAN_REVIEW`). */
export function hasOpenTeamRun(activity: TeamFolderActivityProjection | undefined): boolean {
  if (activity === undefined) return false;
  if (activity.status === 'working' || activity.status === 'review') return true;
  if (activity.currentTask !== null && isDagRunOpenState(activity.currentTask.runState)) {
    return true;
  }
  return activity.recentTasks.some((task) => isDagRunOpenState(task.runState));
}

export function hasOwnedOpenTeamRun(
  activity: TeamFolderActivityProjection | undefined,
  teamId: string,
): boolean {
  if (activity === undefined) return false;
  const isOwnedOpenTask = (task: TeamActiveTaskSummary): boolean =>
    task.ownerTeamId === teamId && isDagRunOpenState(task.runState);
  if (activity.currentTask !== null && isOwnedOpenTask(activity.currentTask)) return true;
  return activity.recentTasks.some(isOwnedOpenTask);
}

function hasEnabledOrgSchedule(
  ledger: NativeOrganizationLedger,
  schedules: readonly ScheduledJobItem[] | undefined,
): boolean {
  if (schedules === undefined || schedules.length === 0) return false;
  const orgId = ledger.organization.organizationId;
  const teamIds = new Set(ledger.teams.map((entry) => entry.team.teamId));
  return schedules.some((job) => {
    if (!job.enabled) return false;
    if (job.organizationId === orgId) return true;
    return job.teamId !== null && teamIds.has(job.teamId);
  });
}

/** True when any team run, live collaboration flow, or enabled organization schedule is active. */
export function hasActiveOrganizationWork(params: {
  readonly ledger: NativeOrganizationLedger;
  readonly teamsById: ReadonlyMap<string, TeamFolderActivityProjection>;
  readonly graph: OrganizationCollaborationGraph;
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
}): boolean {
  const { ledger, teamsById, graph, schedules } = params;
  for (const activity of teamsById.values()) {
    if (hasOpenTeamRun(activity)) return true;
  }
  if (graph.edges.some((edge) => edge.inFlight)) return true;
  if (graph.units.some((unit) => unit.status === 'working' || unit.status === 'review')) {
    return true;
  }
  if (graph.availableRuns.some((run) => isDagRunOpenState(run.runState))) return true;
  return hasEnabledOrgSchedule(ledger, schedules);
}

export interface OrganizationStopTargetCounts {
  readonly runs: number;
  readonly schedules: number;
}

/** Count unique open run ids and active schedules inside the Orchestration owner scope. */
export function countOwnedOrganizationStopTargets(params: {
  readonly ledger: NativeOrganizationLedger;
  readonly teamsById: ReadonlyMap<string, TeamFolderActivityProjection>;
  readonly graph: OrganizationCollaborationGraph;
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
}): OrganizationStopTargetCounts {
  const { ledger, teamsById, graph, schedules } = params;
  const organizationId = ledger.organization.organizationId;
  const teamIds = new Set(ledger.teams.map((entry) => entry.team.teamId));
  const runIds = new Set<string>();
  const includeOwnedOpenRun = (run: TeamActiveTaskSummary): void => {
    const isOrganizationOwner = run.ownerOrganizationId === organizationId;
    const isTeamOwner = run.ownerTeamId !== null && run.ownerTeamId !== undefined && teamIds.has(run.ownerTeamId);
    if ((isOrganizationOwner || isTeamOwner) && isDagRunOpenState(run.runState)) {
      runIds.add(run.dagRunId);
    }
  };
  for (const entry of ledger.teams) {
    const activity = teamsById.get(entry.team.teamId);
    if (activity === undefined) continue;
    if (activity.currentTask !== null) includeOwnedOpenRun(activity.currentTask);
    for (const task of activity.recentTasks) includeOwnedOpenRun(task);
  }
  for (const run of graph.availableRuns) includeOwnedOpenRun(run);
  const scheduleCount = schedules?.filter((job) =>
    job.enabled && (
      job.organizationId === organizationId ||
      (job.teamId !== null && teamIds.has(job.teamId))
    ),
  ).length ?? 0;
  return { runs: runIds.size, schedules: scheduleCount };
}

/** True only for active runs or schedules this organization owns and can stop. */
export function hasOwnedActiveOrganizationWork(params: {
  readonly ledger: NativeOrganizationLedger;
  readonly teamsById: ReadonlyMap<string, TeamFolderActivityProjection>;
  readonly graph: OrganizationCollaborationGraph;
  readonly schedules?: readonly ScheduledJobItem[] | undefined;
}): boolean {
  const targets = countOwnedOrganizationStopTargets(params);
  return targets.runs > 0 || targets.schedules > 0;
}

export function hasActiveOrganizationTeams(ledger: NativeOrganizationLedger): boolean {
  return ledger.teams.some((entry) => !isRetiredTeam(entry));
}

/** Manages team-level stop and organization-wide emergency stop actions with immediate live refresh. */
export function useOrganizationStopActions(params: {
  readonly gatewayUrl?: string | undefined;
  readonly organizationId: string;
  readonly readOnly: boolean;
  readonly onAfterStop: () => void;
}): OrganizationStopController {
  const { gatewayUrl = DEFAULT_GATEWAY_URL, organizationId, readOnly, onAfterStop } = params;
  const { t } = useTranslation();
  const [stoppingTeamId, setStoppingTeamId] = useState<string | null>(null);
  const [stopAllOpen, setStopAllOpen] = useState(false);
  const [stopAllBusy, setStopAllBusy] = useState(false);
  const [stopAllError, setStopAllError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<OrganizationStopFeedback | null>(null);

  const requestStopTeam = useCallback(
    (teamId: string): void => {
      if (readOnly || stoppingTeamId !== null || stopAllBusy) return;
      setStoppingTeamId(teamId);
      setFeedback(null);
      void stopOrganizationTeam(gatewayUrl, organizationId, teamId, false)
        .then((res) => {
          const abortedCount = res.aborted_dag_run_ids.length;
          setFeedback({
            tone: abortedCount === 0 ? 'error' : 'success',
            message: abortedCount === 0
              ? t('organization.stop.noTargets')
              : t('organization.stop.teamStopped', { count: abortedCount }),
          });
          onAfterStop();
        })
        .catch((err: unknown) => {
          setFeedback({ tone: 'error', message: describeOrganizationError(t, err) });
        })
        .finally(() => {
          setStoppingTeamId(null);
        });
    },
    [gatewayUrl, organizationId, readOnly, stoppingTeamId, stopAllBusy, onAfterStop, t],
  );

  const openStopAll = useCallback((): void => {
    if (readOnly || stopAllBusy) return;
    setStopAllError(null);
    setStopAllOpen(true);
  }, [readOnly, stopAllBusy]);

  const closeStopAll = useCallback((): void => {
    if (stopAllBusy) return;
    setStopAllError(null);
    setStopAllOpen(false);
  }, [stopAllBusy]);

  const confirmStopAll = useCallback((): void => {
    if (readOnly || stopAllBusy) return;
    setStopAllBusy(true);
    setStopAllError(null);
    void stopEntireOrganization(gatewayUrl, organizationId, true)
      .then((res) => {
        const abortedCount = res.aborted_dag_run_ids.length;
        const pausedCount = res.paused_schedule_ids.length;
        if (abortedCount === 0 && pausedCount === 0) {
          setStopAllError(t('organization.stop.noTargets'));
          onAfterStop();
          return;
        }
        setStopAllOpen(false);
        setFeedback({
          tone: 'success',
          message: t('organization.stop.organizationStopped', {
            runs: abortedCount,
            schedules: pausedCount,
          }),
        });
        onAfterStop();
      })
      .catch((err: unknown) => {
        setStopAllError(describeOrganizationError(t, err));
      })
      .finally(() => {
        setStopAllBusy(false);
      });
  }, [gatewayUrl, organizationId, readOnly, stopAllBusy, onAfterStop, t]);

  const dismissFeedback = useCallback((): void => {
    setFeedback(null);
  }, []);

  return {
    stoppingTeamId,
    stopAllOpen,
    stopAllBusy,
    stopAllError,
    feedback,
    requestStopTeam,
    openStopAll,
    closeStopAll,
    confirmStopAll,
    dismissFeedback,
  };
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

async function fetchLiveOrganizationSnapshot(params: {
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
  const activeCollabInspection =
    pickedCollab !== null
      ? await fetchOrganizationCollaborationDetailLive(
          gatewayUrl,
          scope.organizationId,
          pickedCollab.collabSessionId,
          reqOpts,
        ).catch(() => null)
      : null;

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
    lastSyncedAtMs: Date.now(),
  };
}

function hasSnapshotActiveWork(snapshot: LiveSyncSnapshot | null): boolean {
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

function computeEffectiveProjection(params: {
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

function useWorkspaceRealtimeSse(params: {
  readonly scope: LiveSyncScope | null;
  readonly gatewayUrl: string;
  readonly onEvent: () => void;
}): boolean {
  const { scope, gatewayUrl, onEvent } = params;
  const [connectedScopeKey, setConnectedScopeKey] = useState<string | null>(null);
  const onEventRef = useRef(onEvent);
  useEffect(() => {
    onEventRef.current = onEvent;
  });

  useEffect(() => {
    if (scope === null || typeof globalThis.EventSource !== 'function') return undefined;
    const baseUrl = resolveOrganizationGatewayBaseUrl(gatewayUrl);
    const streamUrl = `${baseUrl}/orchestrations/workspaces/${encodeURIComponent(scope.workspaceId)}/events`;
    const source = new globalThis.EventSource(streamUrl);
    let debounceTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
    const scheduleRefresh = (): void => {
      if (debounceTimer !== null) return;
      debounceTimer = globalThis.setTimeout(() => {
        debounceTimer = null;
        onEventRef.current();
      }, SSE_DEBOUNCE_MS);
    };
    const handleOpen = (): void => setConnectedScopeKey(scope.scopeKey);
    const handleError = (): void => setConnectedScopeKey(null);

    source.addEventListener('open', handleOpen);
    source.addEventListener('error', handleError);
    source.addEventListener('state_changed', scheduleRefresh);
    source.addEventListener('resync_required', scheduleRefresh);
    source.addEventListener('message', scheduleRefresh);

    return () => {
      if (debounceTimer !== null) globalThis.clearTimeout(debounceTimer);
      source.removeEventListener('open', handleOpen);
      source.removeEventListener('error', handleError);
      source.removeEventListener('state_changed', scheduleRefresh);
      source.removeEventListener('resync_required', scheduleRefresh);
      source.removeEventListener('message', scheduleRefresh);
      source.close();
    };
  }, [scope, gatewayUrl]);

  return scope !== null && connectedScopeKey === scope.scopeKey;
}

function isSignalAborted(signal: AbortSignal): boolean {
  return signal.aborted;
}

export function organizationPollingDelayMs(activeWork: boolean, sseConnected: boolean): number {
  if (sseConnected) {
    return activeWork ? ACTIVE_SSE_FALLBACK_POLL_INTERVAL_MS : IDLE_SSE_FALLBACK_POLL_INTERVAL_MS;
  }
  return activeWork ? ACTIVE_POLL_INTERVAL_MS : IDLE_POLL_INTERVAL_MS;
}

function useLiveSyncPollingLoop(params: {
  readonly scope: LiveSyncScope | null;
  readonly gatewayUrl: string;
  readonly sseConnected: boolean;
  readonly selectedRunId: string | null;
  readonly refreshNonce: number;
  readonly parentDagRuns: readonly DagRun[] | undefined;
  readonly evictedTeamIds: ReadonlySet<string>;
  readonly bundleCacheRef: React.RefObject<Map<string, InspectedOrganizationRunBundle>>;
  readonly fetchImpl: typeof fetch | undefined;
  readonly onSnapshot: (next: LiveSyncSnapshot) => void;
}): void {
  const {
    scope,
    gatewayUrl,
    sseConnected,
    selectedRunId,
    refreshNonce,
    parentDagRuns,
    evictedTeamIds,
    bundleCacheRef,
    fetchImpl,
    onSnapshot,
  } = params;
  const parentRunsRef = useRef(parentDagRuns);
  const evictedRef = useRef(evictedTeamIds);
  const fetchImplRef = useRef(fetchImpl);
  const onSnapshotRef = useRef(onSnapshot);
  useEffect(() => {
    parentRunsRef.current = parentDagRuns;
    evictedRef.current = evictedTeamIds;
    fetchImplRef.current = fetchImpl;
    onSnapshotRef.current = onSnapshot;
  });

  useEffect(() => {
    if (scope === null) return undefined;
    const lifecycle = new AbortController();
    let timer: ReturnType<typeof globalThis.setTimeout> | null = null;
    let activeController: AbortController | null = null;

    const runCycle = async (): Promise<void> => {
      if (isSignalAborted(lifecycle.signal)) return;
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;
      let nextDelay = IDLE_POLL_INTERVAL_MS;
      try {
        const nextSnapshot = await fetchLiveOrganizationSnapshot({
          gatewayUrl,
          scope,
          selectedRunId,
          parentDagRuns: parentRunsRef.current,
          evictedTeamIds: evictedRef.current,
          cache: bundleCacheRef.current,
          signal: controller.signal,
          fetchImpl: fetchImplRef.current,
        });
        if (!isSignalAborted(lifecycle.signal) && !isSignalAborted(controller.signal)) {
          onSnapshotRef.current(nextSnapshot);
          nextDelay = organizationPollingDelayMs(
            hasSnapshotActiveWork(nextSnapshot),
            sseConnected,
          );
        }
      } catch {
        // Keep last valid projection on transient network errors; retry on idle interval.
      }
      if (!isSignalAborted(lifecycle.signal)) {
        timer = globalThis.setTimeout(() => {
          void runCycle();
        }, nextDelay);
      }
    };

    void runCycle();
    return () => {
      lifecycle.abort();
      if (timer !== null) globalThis.clearTimeout(timer);
      activeController?.abort();
    };
  }, [scope, gatewayUrl, sseConnected, selectedRunId, refreshNonce, bundleCacheRef]);
}

/**
 * Self-contained live synchronization hook for Organization Teams & Round-Table graphs.
 * Subscribes to workspace realtime SSE and runs adaptive polling (1.5s active / 4s idle)
 * so new runs, scheduled DAGs, arrows, turn counts, and deliverables update automatically.
 */
export function useOrganizationLiveSync(
  params: UseOrganizationLiveSyncParams,
): OrganizationLiveSyncResult {
  const {
    ledger,
    profiles,
    gatewayUrl = DEFAULT_GATEWAY_URL,
    online = true,
    enabled,
    selectedRunId = null,
    parentDagRuns,
    parentTeamsActivityById,
    parentCollaborationGraph,
    fetchImpl,
  } = params;

  const isEnabled = enabled ?? (import.meta.env.MODE !== 'test' || fetchImpl !== undefined);
  const parsedWorkspaceId = useMemo(
    () => tryParseWorkspaceId(ledger.organization.workspaceId),
    [ledger.organization.workspaceId],
  );
  const organizationId = ledger.organization.organizationId;
  const scope = useMemo<LiveSyncScope | null>(
    () =>
      isEnabled && online && parsedWorkspaceId !== null
        ? {
            workspaceId: parsedWorkspaceId,
            organizationId,
            scopeKey: `${parsedWorkspaceId}:${organizationId}`,
          }
        : null,
    [isEnabled, online, parsedWorkspaceId, organizationId],
  );

  const [snapshot, setSnapshot] = useState<LiveSyncSnapshot | null>(null);
  const [evictedTeamIds, setEvictedTeamIds] = useState<ReadonlySet<string>>(() => new Set());
  const [refreshNonce, setRefreshNonce] = useState(0);
  const bundleCacheRef = useRef(new Map<string, InspectedOrganizationRunBundle>());

  const refreshNow = useCallback((): void => {
    setRefreshNonce((prev) => prev + 1);
  }, []);

  const evictTeam = useCallback((teamId: string): void => {
    bundleCacheRef.current.clear();
    setEvictedTeamIds((prev) => {
      const next = new Set(prev);
      next.add(teamId);
      return next;
    });
    setSnapshot((prev) =>
      prev === null
        ? null
        : { ...prev, inspectedRuns: prev.inspectedRuns.filter((b) => b.run.teamId !== teamId) },
    );
    setRefreshNonce((prev) => prev + 1);
  }, []);

  const sseConnected = useWorkspaceRealtimeSse({ scope, gatewayUrl, onEvent: refreshNow });
  useLiveSyncPollingLoop({
    scope,
    gatewayUrl,
sseConnected,
    selectedRunId,
    refreshNonce,
    parentDagRuns,
    evictedTeamIds,
    bundleCacheRef,
    fetchImpl,
    onSnapshot: setSnapshot,
  });

  const scopedSnapshot =
    scope !== null && snapshot?.scopeKey === scope.scopeKey ? snapshot : null;
  const effective = useMemo(
    () =>
      computeEffectiveProjection({
        scopedSnapshot,
        selectedRunId,
        ledger,
        profiles,
        parentTeamsActivityById,
        parentCollaborationGraph,
        parentDagRuns,
        evictedTeamIds,
      }),
    [
      scopedSnapshot,
      selectedRunId,
      ledger,
      profiles,
      parentTeamsActivityById,
      parentCollaborationGraph,
      parentDagRuns,
      evictedTeamIds,
    ],
  );
  const hasLiveRun = useMemo(() => {
    if (hasSnapshotActiveWork(scopedSnapshot)) return true;
    for (const team of effective.teamsById.values()) {
      if (team.status === 'working' || team.status === 'review') return true;
    }
    return effective.graph.edges.some((edge) => edge.inFlight);
  }, [scopedSnapshot, effective.teamsById, effective.graph.edges]);

  return {
    teamsById: effective.teamsById,
    collaborationGraph: effective.graph,
    hasLiveRun,
    liveSyncActive: scope !== null,
    sseConnected,
    lastSyncedAtMs: scopedSnapshot !== null ? scopedSnapshot.lastSyncedAtMs : null,
    refreshNow,
    evictTeam,
  };
}
