import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isDagRunInProgressState } from '../../../../shared/executionContracts';
import type { WorkspaceId } from '../../../../shared/ids';
import type { GatewayClient } from '../../../api/gatewayClient';
import type { NativeOrganizationLedger } from '../../../api/nativeOrganizationTypes';
import type { OrganizationMissionSummary } from '../../../api/organizationMissionTypes';
import type {
  OrganizationCollabInspection,
  OrganizationCollabSession,
} from '../../../api/organizationCollabTypes';
import { tryParseWorkspaceId } from '../../../api/snapshotOutputHelpers';
import type { DagRun, EdgeDispatchedPromptReceipt } from '../../../api/types';
import type { AgentProfileView } from '../../types/uiModels';
import { isRetiredTeam } from '../organizationLedgerUi';
import type { OrganizationMissionAccess } from '../missions/useTeamMissions';
import {
  buildOrganizationUnitIndex,
  compareRunsNewestFirst,
  isBundleActivelyRunning,
  isOpenTaskBundle,
  isRunRelevantToOrganization,
} from './organizationActivityHelpers';
import {
  clearOrganizationCollabCache,
  loadOrganizationCollabState,
  selectRunsToInspectWithCollab,
  type OrganizationCollabLiveClient,
} from './organizationCollabHydration';
import { isCollabSessionInProgress } from './organizationCollabPacketProjection';
import {
  buildOrganizationLiveProjection,
  createEmptyOrganizationLiveProjection,
  type InspectedOrganizationRunBundle,
  type OrganizationLiveProjection,
} from './organizationCollaborationModel';
import type {
  OrganizationCollaborationGraph,
  TeamFolderActivityProjection,
} from './organizationViewContracts';
import { putBounded } from '../../../lib/mapUtils';

const DAG_RUN_LIST_LIMIT = 10;
const MAX_INSPECTED_RUNS = 4;
const DAG_EVENT_LIST_LIMIT = 128;
const LIVE_POLL_INTERVAL_MS = 1_200;
const MAX_CACHED_SCOPES = 6;
const MAX_CACHED_SETTLED_RUNS = 24;

const SNAPSHOT_CACHE = new Map<string, LiveActivitySnapshot>();
const SETTLED_RUN_CACHE = new Map<string, InspectedOrganizationRunBundle>();

export interface OrganizationLiveClient extends OrganizationCollabLiveClient {
  readonly listDagRuns: GatewayClient['listDagRuns'];
  readonly inspectDagRun: GatewayClient['inspectDagRun'];
  readonly listDagRunEvents: GatewayClient['listDagRunEvents'];
  readonly getDagRunConvergence: GatewayClient['getDagRunConvergence'];
  readonly streamSnapshotOutput: GatewayClient['streamSnapshotOutput'];
  readonly deleteOrganizationCollaboration: GatewayClient['deleteOrganizationCollaboration'];
}

export type OrganizationLiveMissionsAccess = Pick<
  OrganizationMissionAccess,
  'reader'
>;

export interface UseOrganizationLiveActivityParams {
  readonly client?: OrganizationLiveClient | undefined;
  readonly workspaceId: string | null;
  readonly ledger: NativeOrganizationLedger | null;
  readonly profiles: readonly AgentProfileView[];
  readonly missionsAccess?: OrganizationLiveMissionsAccess | undefined;
  readonly online?: boolean | undefined;
  readonly refreshTick?: number | undefined;
  readonly realtimeTick?: number | undefined;
  readonly selectedRunId?: string | null | undefined;
  readonly defaultToLatestRun?: boolean | undefined;
}

export interface OrganizationLiveActivityResult {
  readonly teamsById: ReadonlyMap<string, TeamFolderActivityProjection>;
  readonly collaborationGraph: OrganizationCollaborationGraph;
  readonly refresh: () => void;
}

interface LiveActivitySnapshot {
  readonly scopeKey: string;
  readonly inspectedRuns: readonly InspectedOrganizationRunBundle[];
  readonly missionsByTeamId: ReadonlyMap<string, readonly OrganizationMissionSummary[]>;
  readonly collabSessions: readonly OrganizationCollabSession[];
  readonly activeCollabInspection: OrganizationCollabInspection | null;
  readonly allCollabChildRunIds: ReadonlySet<string>;
}

interface StableFetchScope {
  readonly workspaceId: WorkspaceId;
  readonly organizationId: string;
  readonly activeTeamIdsKey: string;
  readonly scopeKey: string;
}

export function clearOrganizationLiveActivityCaches(): void {
  SNAPSHOT_CACHE.clear();
  SETTLED_RUN_CACHE.clear();
  clearOrganizationCollabCache();
}

function resolveReceipts(
  convergenceReceipts: readonly EdgeDispatchedPromptReceipt[] | undefined,
  inspectionReceipts: readonly EdgeDispatchedPromptReceipt[] | undefined,
): readonly EdgeDispatchedPromptReceipt[] {
  if (convergenceReceipts !== undefined && convergenceReceipts.length > 0) return convergenceReceipts;
  return inspectionReceipts ?? [];
}

async function inspectSingleRunBundle(
  client: OrganizationLiveClient,
  workspaceId: WorkspaceId,
  run: DagRun,
  signal: AbortSignal,
): Promise<InspectedOrganizationRunBundle> {
  const cacheKey = `${workspaceId}:${run.dagRunId}:${String(run.revision)}`;
  const cached = SETTLED_RUN_CACHE.get(cacheKey);
  if (cached !== undefined && !isDagRunInProgressState(run.state)) return cached;

  const [inspection, eventsPage] = await Promise.all([
    client.inspectDagRun(workspaceId, run.dagRunId, signal).catch(() => null),
    client.listDagRunEvents(workspaceId, run.dagRunId, { limit: DAG_EVENT_LIST_LIMIT }, signal).catch(() => null),
  ]);
  const needConvergence = (inspection?.promptReceipts?.length ?? 0) === 0;
  const convergence = needConvergence
    ? await client.getDagRunConvergence(workspaceId, run.dagRunId, signal).catch(() => null)
    : null;
  const bundle: InspectedOrganizationRunBundle = {
    run: inspection !== null ? inspection.run : run,
    inspection,
    events: eventsPage !== null ? eventsPage.events : [],
    promptReceipts: resolveReceipts(convergence?.promptReceipts, inspection?.promptReceipts),
  };
  if (!isDagRunInProgressState(bundle.run.state) && inspection !== null) {
    putBounded(SETTLED_RUN_CACHE, cacheKey, bundle, MAX_CACHED_SETTLED_RUNS);
  }
  return bundle;
}

async function loadTeamMissionsMap(
  missionsAccess: OrganizationLiveMissionsAccess | undefined,
  organizationId: string,
  activeTeamIds: readonly string[],
  signal: AbortSignal,
): Promise<ReadonlyMap<string, readonly OrganizationMissionSummary[]>> {
  if (missionsAccess === undefined || activeTeamIds.length === 0) return new Map();
  const results = await Promise.all(
    activeTeamIds.map(async (teamId) => {
      const list = await missionsAccess.reader.listOrganizationMissions(organizationId, teamId, signal).catch(() => null);
      return list !== null ? ([teamId, list.missions] as const) : null;
    }),
  );
  const map = new Map<string, readonly OrganizationMissionSummary[]>();
  for (const entry of results) {
    if (entry !== null) map.set(entry[0], entry[1]);
  }
  return map;
}

function isAborted(signal: AbortSignal): boolean {
  return signal.aborted;
}

async function runTwoPhaseHydration(params: {
  readonly scope: StableFetchScope;
  readonly client: OrganizationLiveClient;
  readonly missionsAccess: OrganizationLiveMissionsAccess | undefined;
  readonly selectedRunId: string | null;
  readonly existingMissions: ReadonlyMap<string, readonly OrganizationMissionSummary[]>;
  readonly isColdLoad: boolean;
  readonly signal: AbortSignal;
  readonly onSnapshot: (next: LiveActivitySnapshot) => void;
}): Promise<void> {
  const { scope, client, missionsAccess, selectedRunId, existingMissions, isColdLoad, signal, onSnapshot } = params;
  const activeTeamIds = scope.activeTeamIdsKey.length > 0 ? scope.activeTeamIdsKey.split(',') : [];
  const missionsPromise = loadTeamMissionsMap(missionsAccess, scope.organizationId, activeTeamIds, signal);
  const [runs, collabState] = await Promise.all([
    client.listDagRuns(scope.workspaceId, DAG_RUN_LIST_LIMIT, signal),
    loadOrganizationCollabState(client, scope.organizationId, selectedRunId, signal),
  ]);
  const selectedRuns = selectRunsToInspectWithCollab(
    runs,
    scope.organizationId,
    selectedRunId,
    collabState.activeCollabInspection,
    MAX_INSPECTED_RUNS,
  );
  const primaryRun = selectedRuns[0];

  if (isColdLoad && primaryRun !== undefined) {
    const primaryBundle = await inspectSingleRunBundle(client, scope.workspaceId, primaryRun, signal);
    if (isAborted(signal)) return;
    onSnapshot({
      scopeKey: scope.scopeKey,
      inspectedRuns: [primaryBundle],
      missionsByTeamId: existingMissions,
      collabSessions: collabState.collabSessions,
      activeCollabInspection: collabState.activeCollabInspection,
      allCollabChildRunIds: collabState.allCollabChildRunIds,
    });
    const [restBundles, missionsByTeamId] = await Promise.all([
      Promise.all(selectedRuns.slice(1).map((r) => inspectSingleRunBundle(client, scope.workspaceId, r, signal))),
      missionsPromise,
    ]);
    if (isAborted(signal)) return;
    onSnapshot({
      scopeKey: scope.scopeKey,
      inspectedRuns: [primaryBundle, ...restBundles],
      missionsByTeamId,
      collabSessions: collabState.collabSessions,
      activeCollabInspection: collabState.activeCollabInspection,
      allCollabChildRunIds: collabState.allCollabChildRunIds,
    });
    return;
  }

  const [inspectedRuns, missionsByTeamId] = await Promise.all([
    Promise.all(selectedRuns.map((r) => inspectSingleRunBundle(client, scope.workspaceId, r, signal))),
    missionsPromise,
  ]);
  if (isAborted(signal)) return;
  onSnapshot({
    scopeKey: scope.scopeKey,
    inspectedRuns,
    missionsByTeamId,
    collabSessions: collabState.collabSessions,
    activeCollabInspection: collabState.activeCollabInspection,
    allCollabChildRunIds: collabState.allCollabChildRunIds,
  });
}

function resolveStableScope(
  hasClient: boolean,
  workspaceId: WorkspaceId | null,
  ledger: NativeOrganizationLedger | null,
  online: boolean,
): StableFetchScope | null {
  if (!online || !hasClient || workspaceId === null || ledger === null) return null;
  const organizationId = ledger.organization.organizationId;
  const activeTeamIdsKey = ledger.teams
    .filter((entry) => !isRetiredTeam(entry))
    .map((entry) => entry.team.teamId)
    .join(',');
  return { workspaceId, organizationId, activeTeamIdsKey, scopeKey: `${workspaceId}:${organizationId}` };
}

function useLiveActivityFetcher(params: {
  readonly scope: StableFetchScope | null;
  readonly client: OrganizationLiveClient | undefined;
  readonly missionsAccess: OrganizationLiveMissionsAccess | undefined;
  readonly selectedRunId: string | null;
  readonly refreshTick: number;
  readonly realtimeTick: number;
}): {
  readonly activeSnapshot: LiveActivitySnapshot | null;
  readonly refresh: () => void;
} {
  const { scope, client, missionsAccess, selectedRunId, refreshTick, realtimeTick } = params;
  const [snapshot, setSnapshot] = useState<LiveActivitySnapshot | null>(() =>
    scope !== null ? (SNAPSHOT_CACHE.get(scope.scopeKey) ?? null) : null,
  );
  const [manualTick, setManualTick] = useState(0);
  const clientRef = useRef(client);
  const missionsRef = useRef(missionsAccess);
  const snapshotRef = useRef(snapshot);
  const inFlightRef = useRef<AbortController | null>(null);
  const rerunRef = useRef(false);
  const seenRealtimeTickRef = useRef(realtimeTick);

  useEffect(() => {
    clientRef.current = client;
    missionsRef.current = missionsAccess;
    snapshotRef.current = snapshot;
  });

  const refresh = useCallback((): void => {
    setManualTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const activeClient = clientRef.current;
    rerunRef.current = false;
    if (scope === null || activeClient === undefined) {
      inFlightRef.current?.abort();
      inFlightRef.current = null;
      return undefined;
    }
    const cached = SNAPSHOT_CACHE.get(scope.scopeKey);
    if (cached !== undefined && snapshotRef.current?.scopeKey !== scope.scopeKey) {
      setSnapshot(cached);
    }
    inFlightRef.current?.abort();
    const controller = new AbortController();
    inFlightRef.current = controller;
    const currentScopeSnapshot =
      snapshotRef.current?.scopeKey === scope.scopeKey ? snapshotRef.current : cached;
    void runTwoPhaseHydration({
      scope,
      client: activeClient,
      missionsAccess: missionsRef.current,
      selectedRunId,
      existingMissions: currentScopeSnapshot?.missionsByTeamId ?? new Map(),
      isColdLoad: currentScopeSnapshot === undefined,
      signal: controller.signal,
      onSnapshot: (next) => {
        putBounded(SNAPSHOT_CACHE, scope.scopeKey, next, MAX_CACHED_SCOPES);
        setSnapshot(next);
      },
    })
      .catch(() => undefined)
      .finally(() => {
        if (inFlightRef.current !== controller) return;
        inFlightRef.current = null;
        if (rerunRef.current) setManualTick((prev) => prev + 1);
      });

    return () => {
      controller.abort();
      if (inFlightRef.current === controller) inFlightRef.current = null;
    };
  }, [scope, selectedRunId, refreshTick, manualTick]);

  // Realtime events can arrive faster than one load takes, so an event waits for the load in flight.
  // Aborting it instead would keep the view from ever updating during a busy run.
  useEffect(() => {
    if (seenRealtimeTickRef.current === realtimeTick) return;
    seenRealtimeTickRef.current = realtimeTick;
    if (inFlightRef.current === null) setManualTick((prev) => prev + 1);
    else rerunRef.current = true;
  }, [realtimeTick]);

  const activeSnapshot =
    scope !== null
      ? snapshot?.scopeKey === scope.scopeKey
        ? snapshot
        : (SNAPSHOT_CACHE.get(scope.scopeKey) ?? null)
      : null;
  const hasLiveRun =
    activeSnapshot !== null &&
    (activeSnapshot.inspectedRuns.some((b) => isBundleActivelyRunning(b)) ||
      (activeSnapshot.activeCollabInspection !== null &&
        isCollabSessionInProgress(activeSnapshot.activeCollabInspection.session.state)));

  useEffect(() => {
    if (scope === null || !hasLiveRun) return undefined;
    const timer = globalThis.setInterval(() => {
      if (inFlightRef.current === null && document.visibilityState === 'visible') {
        setManualTick((prev) => prev + 1);
      }
    }, LIVE_POLL_INTERVAL_MS);
    return () => {
      globalThis.clearInterval(timer);
    };
  }, [scope, hasLiveRun]);

  return { activeSnapshot, refresh };
}

function resolveAutoLatestRunId(
  ledger: NativeOrganizationLedger,
  profiles: readonly AgentProfileView[],
  inspectedRuns: readonly InspectedOrganizationRunBundle[],
  activeCollabInspection: OrganizationCollabInspection | null,
): string | null {
  if (activeCollabInspection !== null && activeCollabInspection.session.state !== 'ABORTED') {
    return activeCollabInspection.session.collabSessionId;
  }
  const index = buildOrganizationUnitIndex(ledger, profiles);
  const candidates = inspectedRuns
    .filter((b) => b.run.state !== 'ABORTED' && isRunRelevantToOrganization(b, index))
    .sort(compareRunsNewestFirst);
  const openRun = candidates.find((b) => isOpenTaskBundle(b));
  return openRun?.run.dagRunId ?? candidates[0]?.run.dagRunId ?? null;
}

export function useOrganizationLiveActivity(
  params: UseOrganizationLiveActivityParams,
): OrganizationLiveActivityResult {
  const {
    client,
    workspaceId,
    ledger,
    profiles,
    missionsAccess,
    online = true,
    refreshTick = 0,
    realtimeTick = 0,
    selectedRunId = null,
    defaultToLatestRun = false,
  } = params;
  const parsedWorkspaceId = useMemo(() => tryParseWorkspaceId(workspaceId), [workspaceId]);
  const hasClient = client !== undefined;
  const scope = useMemo(
    () => resolveStableScope(hasClient, parsedWorkspaceId, ledger, online),
    [hasClient, parsedWorkspaceId, ledger, online],
  );
  const { activeSnapshot, refresh } = useLiveActivityFetcher({
    scope,
    client,
    missionsAccess,
    selectedRunId,
    refreshTick,
    realtimeTick,
  });
  const projection = useMemo<OrganizationLiveProjection>(() => {
    if (ledger === null) return createEmptyOrganizationLiveProjection(selectedRunId);
    const runs = activeSnapshot !== null ? activeSnapshot.inspectedRuns : [];
    const collabSessions = activeSnapshot !== null ? activeSnapshot.collabSessions : [];
    const activeCollabInspection =
      activeSnapshot !== null ? activeSnapshot.activeCollabInspection : null;
    const effectiveRunId =
      selectedRunId === null && defaultToLatestRun
        ? resolveAutoLatestRunId(ledger, profiles, runs, activeCollabInspection)
        : selectedRunId;
    return buildOrganizationLiveProjection({
      ledger,
      profiles,
      inspectedRuns: runs,
      missionsByTeamId: activeSnapshot !== null ? activeSnapshot.missionsByTeamId : undefined,
      collabSessions,
      activeCollabInspection,
      allCollabChildRunIds: activeSnapshot !== null ? activeSnapshot.allCollabChildRunIds : undefined,
      selectedRunId: effectiveRunId,
    });
  }, [ledger, profiles, activeSnapshot, selectedRunId, defaultToLatestRun]);

  return {
    teamsById: projection.teamsById,
    collaborationGraph: projection.collaborationGraph,
    refresh,
  };
}
