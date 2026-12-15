import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isDagRunInProgressState } from '../../../../shared/executionContracts';
import type { SnapshotId, WorkspaceId } from '../../../../shared/ids';
import { dagRunSnapshotFilter } from '../../../api/dagRunSnapshot';
import type { GatewayClient } from '../../../api/gatewayClient';
import type { NativeOrganizationLedger } from '../../../api/nativeOrganizationTypes';
import type { OrganizationMissionSummary } from '../../../api/organizationMissionTypes';
import { tryParseWorkspaceId } from '../../../api/snapshotOutputHelpers';
import type { DagRun, DagRunMember, EdgeDispatchedPromptReceipt } from '../../../api/types';
import type { AgentProfileView } from '../../types/uiModels';
import { isRetiredTeam } from '../organizationLedgerUi';
import type { NativeOrganizationsController } from '../useNativeOrganizations';
import {
  buildOrganizationUnitIndex,
  compareRunsNewestFirst,
  isOpenTaskBundle,
  isRunRelevantToOrganization,
} from './organizationActivityHelpers';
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

const DAG_RUN_LIST_LIMIT = 12;
const MAX_INSPECTED_RUNS = 6;
const DAG_EVENT_LIST_LIMIT = 128;
const LIVE_POLL_INTERVAL_MS = 2_000;
const LIVE_STREAM_TIMEOUT_MS = 600;

export interface OrganizationLiveClient {
  readonly listDagRuns: GatewayClient['listDagRuns'];
  readonly inspectDagRun: GatewayClient['inspectDagRun'];
  readonly listDagRunEvents: GatewayClient['listDagRunEvents'];
  readonly getDagRunConvergence?: GatewayClient['getDagRunConvergence'] | undefined;
  readonly streamSnapshotOutput?: GatewayClient['streamSnapshotOutput'] | undefined;
  readonly readExecutionStream?:
    | ((
        workspaceId: WorkspaceId,
        snapshotId: SnapshotId,
        fromOffset?: number,
        signal?: AbortSignal,
      ) => Promise<{ readonly text: string } | string | null>)
    | undefined;
}

export type OrganizationLiveMissionsAccess = Pick<
  NativeOrganizationsController['missions'],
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
  readonly projection: OrganizationLiveProjection;
  readonly teamsById: ReadonlyMap<string, TeamFolderActivityProjection>;
  readonly collaborationGraph: OrganizationCollaborationGraph;
  readonly hasLiveRun: boolean;
  readonly loading: boolean;
  readonly lastSyncedAtMs: number | null;
  readonly refresh: () => void;
}

interface LiveActivitySnapshot {
  readonly scopeKey: string;
  readonly inspectedRuns: readonly InspectedOrganizationRunBundle[];
  readonly missionsByTeamId: ReadonlyMap<string, readonly OrganizationMissionSummary[]>;
  readonly lastSyncedAtMs: number;
}

interface LiveFetchTarget {
  readonly client: OrganizationLiveClient;
  readonly workspaceId: WorkspaceId;
  readonly organizationId: string;
  readonly activeTeamIdsKey: string;
  readonly scopeKey: string;
}

function selectRunsToInspect(
  runs: readonly DagRun[],
  organizationId: string,
  selectedRunId: string | null,
): readonly DagRun[] {
  const relevant = runs
    .filter((run) => run.organizationId === undefined || run.organizationId === null || run.organizationId === organizationId)
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs || b.createdAtMs - a.createdAtMs);
  const top = relevant.slice(0, MAX_INSPECTED_RUNS);
  if (selectedRunId === null || top.some((run) => run.dagRunId === selectedRunId)) return top;
  const selected = relevant.find((run) => run.dagRunId === selectedRunId);
  return selected !== undefined ? [...top.slice(0, MAX_INSPECTED_RUNS - 1), selected] : top;
}

async function consumeSsePrefixFrames(
  stream: ReturnType<NonNullable<OrganizationLiveClient['streamSnapshotOutput']>>,
): Promise<string> {
  let text = '';
  for await (const frame of stream) {
    if (frame.type === 'snapshot_prefix') {
      text = frame.payload.text;
      if (text.length > 0) break;
    } else if (frame.type === 'delta') {
      text += frame.payload.chunk;
    } else {
      break;
    }
  }
  return text;
}

async function readStreamViaSsePrefix(
  streamSnapshotOutput: NonNullable<OrganizationLiveClient['streamSnapshotOutput']>,
  workspaceId: WorkspaceId,
  run: DagRun,
  member: DagRunMember,
  snapshotId: SnapshotId,
  parentSignal: AbortSignal,
): Promise<string | null> {
  const localController = new AbortController();
  const onParentAbort = (): void => {
    localController.abort();
  };
  parentSignal.addEventListener('abort', onParentAbort, { once: true });
  const timer = globalThis.setTimeout(onParentAbort, LIVE_STREAM_TIMEOUT_MS);
  try {
    const filter = { ...dagRunSnapshotFilter(run, member), fromOffset: 0 };
    const text = await consumeSsePrefixFrames(
      streamSnapshotOutput(workspaceId, snapshotId, filter, localController.signal),
    );
    return text.trim().length > 0 ? text : null;
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timer);
    parentSignal.removeEventListener('abort', onParentAbort);
    localController.abort();
  }
}

async function readViaExecutionStreamFn(
  readFn: NonNullable<OrganizationLiveClient['readExecutionStream']>,
  workspaceId: WorkspaceId,
  snapshotId: SnapshotId,
  signal: AbortSignal,
): Promise<string | null> {
  const raw = await readFn(workspaceId, snapshotId, 0, signal).catch(() => null);
  const text = typeof raw === 'string' ? raw : raw !== null ? raw.text : '';
  return text.trim().length > 0 ? text : null;
}

async function readWorkingMemberStream(
  client: OrganizationLiveClient,
  workspaceId: WorkspaceId,
  run: DagRun,
  member: DagRunMember,
  signal: AbortSignal,
): Promise<readonly [string, string] | null> {
  const snapshotId = member.activeSnapshotId;
  if (member.memberState !== 'WORKING' || snapshotId === null) return null;
  const text =
    typeof client.readExecutionStream === 'function'
      ? await readViaExecutionStreamFn(client.readExecutionStream, workspaceId, snapshotId, signal)
      : typeof client.streamSnapshotOutput === 'function'
        ? await readStreamViaSsePrefix(client.streamSnapshotOutput, workspaceId, run, member, snapshotId, signal)
        : null;
  return text !== null ? [member.memberId, text] : null;
}

async function loadLiveStreamsForMembers(
  client: OrganizationLiveClient,
  workspaceId: WorkspaceId,
  run: DagRun,
  members: readonly DagRunMember[],
  signal: AbortSignal,
): Promise<ReadonlyMap<string, string>> {
  const working = members.filter((m) => m.memberState === 'WORKING' && m.activeSnapshotId !== null);
  if (working.length === 0) return new Map();
  const entries = await Promise.all(
    working.map((member) => readWorkingMemberStream(client, workspaceId, run, member, signal)),
  );
  const map = new Map<string, string>();
  for (const entry of entries) {
    if (entry !== null) map.set(entry[0], entry[1]);
  }
  return map;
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
  const convergencePromise =
    typeof client.getDagRunConvergence === 'function'
      ? client.getDagRunConvergence(workspaceId, run.dagRunId, signal).catch(() => null)
      : Promise.resolve(null);
  const [inspection, eventsPage, convergence] = await Promise.all([
    client.inspectDagRun(workspaceId, run.dagRunId, signal).catch(() => null),
    client.listDagRunEvents(workspaceId, run.dagRunId, { limit: DAG_EVENT_LIST_LIMIT }, signal).catch(() => null),
    convergencePromise,
  ]);
  const liveStreamsByMemberId =
    inspection !== null
      ? await loadLiveStreamsForMembers(client, workspaceId, inspection.run, inspection.members, signal)
      : new Map<string, string>();
  return {
    run: inspection !== null ? inspection.run : run,
    inspection,
    events: eventsPage !== null ? eventsPage.events : [],
    promptReceipts: resolveReceipts(convergence?.promptReceipts, inspection?.promptReceipts),
    liveStreamsByMemberId,
  };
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

async function fetchOrganizationLiveSnapshot(
  target: LiveFetchTarget,
  missionsAccess: OrganizationLiveMissionsAccess | undefined,
  selectedRunId: string | null,
  signal: AbortSignal,
): Promise<LiveActivitySnapshot> {
  const activeTeamIds = target.activeTeamIdsKey.length > 0 ? target.activeTeamIdsKey.split(',') : [];
  const [runs, missionsByTeamId] = await Promise.all([
    target.client.listDagRuns(target.workspaceId, DAG_RUN_LIST_LIMIT, signal),
    loadTeamMissionsMap(missionsAccess, target.organizationId, activeTeamIds, signal),
  ]);
  const selectedRuns = selectRunsToInspect(runs, target.organizationId, selectedRunId);
  const inspectedRuns = await Promise.all(
    selectedRuns.map((run) => inspectSingleRunBundle(target.client, target.workspaceId, run, signal)),
  );
  return { scopeKey: target.scopeKey, inspectedRuns, missionsByTeamId, lastSyncedAtMs: Date.now() };
}

function resolveFetchTarget(
  client: OrganizationLiveClient | undefined,
  workspaceId: WorkspaceId | null,
  ledger: NativeOrganizationLedger | null,
  online: boolean,
): LiveFetchTarget | null {
  if (!online || client === undefined || workspaceId === null || ledger === null) return null;
  const organizationId = ledger.organization.organizationId;
  const activeTeamIdsKey = ledger.teams
    .filter((entry) => !isRetiredTeam(entry))
    .map((entry) => entry.team.teamId)
    .join(',');
  return { client, workspaceId, organizationId, activeTeamIdsKey, scopeKey: `${workspaceId}:${organizationId}` };
}

function useLiveActivityFetcher(params: {
  readonly target: LiveFetchTarget | null;
  readonly missionsAccess: OrganizationLiveMissionsAccess | undefined;
  readonly selectedRunId: string | null;
  readonly combinedTick: string;
}): {
  readonly activeSnapshot: LiveActivitySnapshot | null;
  readonly loading: boolean;
  readonly hasLiveRun: boolean;
  readonly refresh: () => void;
} {
  const { target, missionsAccess, selectedRunId, combinedTick } = params;
  const [snapshot, setSnapshot] = useState<LiveActivitySnapshot | null>(null);
  const [failedScopeKey, setFailedScopeKey] = useState<string | null>(null);
  const [manualTick, setManualTick] = useState(0);
  const inFlightRef = useRef<AbortController | null>(null);

  const refresh = useCallback((): void => {
    setManualTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (target === null) {
      inFlightRef.current?.abort();
      inFlightRef.current = null;
      return undefined;
    }
    inFlightRef.current?.abort();
    const controller = new AbortController();
    inFlightRef.current = controller;

    void fetchOrganizationLiveSnapshot(target, missionsAccess, selectedRunId, controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        setSnapshot(next);
        setFailedScopeKey(null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailedScopeKey(target.scopeKey);
      })
      .finally(() => {
        if (inFlightRef.current === controller) inFlightRef.current = null;
      });

    return () => {
      controller.abort();
      if (inFlightRef.current === controller) inFlightRef.current = null;
    };
  }, [target, missionsAccess, selectedRunId, combinedTick, manualTick]);

  const activeSnapshot = target !== null && snapshot?.scopeKey === target.scopeKey ? snapshot : null;
  const hasLiveRun =
    activeSnapshot !== null && activeSnapshot.inspectedRuns.some((b) => isDagRunInProgressState(b.run.state));

  useEffect(() => {
    if (target === null || !hasLiveRun) return undefined;
    const timer = globalThis.setInterval(() => {
      if (inFlightRef.current === null) setManualTick((prev) => prev + 1);
    }, LIVE_POLL_INTERVAL_MS);
    return () => {
      globalThis.clearInterval(timer);
    };
  }, [target, hasLiveRun]);

  const loading = target !== null && activeSnapshot === null && failedScopeKey !== target.scopeKey;
  return { activeSnapshot, loading, hasLiveRun, refresh };
}

function resolveAutoLatestRunId(
  ledger: NativeOrganizationLedger,
  profiles: readonly AgentProfileView[],
  inspectedRuns: readonly InspectedOrganizationRunBundle[],
): string | null {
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
  const target = useMemo(
    () => resolveFetchTarget(client, parsedWorkspaceId, ledger, online),
    [client, parsedWorkspaceId, ledger, online],
  );
  const { activeSnapshot, loading, hasLiveRun, refresh } = useLiveActivityFetcher({
    target,
    missionsAccess,
    selectedRunId,
    combinedTick: `${String(refreshTick)}:${String(realtimeTick)}`,
  });
  const projection = useMemo<OrganizationLiveProjection>(() => {
    if (ledger === null) return createEmptyOrganizationLiveProjection(selectedRunId);
    const runs = activeSnapshot !== null ? activeSnapshot.inspectedRuns : [];
    const effectiveRunId =
      selectedRunId === null && defaultToLatestRun
        ? resolveAutoLatestRunId(ledger, profiles, runs)
        : selectedRunId;
    return buildOrganizationLiveProjection({
      ledger,
      profiles,
      inspectedRuns: runs,
      missionsByTeamId: activeSnapshot !== null ? activeSnapshot.missionsByTeamId : undefined,
      selectedRunId: effectiveRunId,
    });
  }, [ledger, profiles, activeSnapshot, selectedRunId, defaultToLatestRun]);

  return {
    projection,
    teamsById: projection.teamsById,
    collaborationGraph: projection.collaborationGraph,
    hasLiveRun,
    loading,
    lastSyncedAtMs: activeSnapshot !== null ? activeSnapshot.lastSyncedAtMs : null,
    refresh,
  };
}
