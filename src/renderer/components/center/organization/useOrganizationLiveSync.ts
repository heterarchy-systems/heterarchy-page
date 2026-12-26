import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_GATEWAY_URL } from '../../../../shared/ipc';
import type { NativeOrganizationLedger } from '../../../api/nativeOrganizationTypes';
import { resolveOrganizationGatewayBaseUrl } from '../../../api/organizationControlClient';
import { tryParseWorkspaceId } from '../../../api/snapshotOutputHelpers';
import type { DagRun } from '../../../api/types';
import type { AgentProfileView } from '../../types/uiModels';
import type { InspectedOrganizationRunBundle } from './organizationCollaborationModel';
import {
  computeEffectiveProjection,
  fetchLiveOrganizationSnapshot,
  hasSnapshotActiveWork,
  type LiveSyncScope,
  type LiveSyncSnapshot,
} from './organizationLiveSyncSnapshot';
import type {
  OrganizationCollaborationGraph,
  TeamFolderActivityProjection,
} from './organizationViewContracts';
import {
  countOwnedOrganizationStopTargets,
  hasActiveOrganizationTeams,
  hasOpenTeamRun,
  hasOwnedOpenTeamRun,
  useOrganizationStopActions,
  type OrganizationStopController,
  type OrganizationStopFeedback,
  type OrganizationStopTargetCounts,
} from './useOrganizationStopActions';

export {
  countOwnedOrganizationStopTargets,
  hasActiveOrganizationTeams,
  hasOpenTeamRun,
  hasOwnedOpenTeamRun,
  useOrganizationStopActions,
  type OrganizationStopController,
  type OrganizationStopFeedback,
  type OrganizationStopTargetCounts,
};

const ACTIVE_POLL_INTERVAL_MS = 1_500;
const IDLE_POLL_INTERVAL_MS = 4_000;
const ACTIVE_SSE_FALLBACK_POLL_INTERVAL_MS = 3_000;
const IDLE_SSE_FALLBACK_POLL_INTERVAL_MS = 8_000;
const SSE_DEBOUNCE_MS = 250;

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
  readonly evictRun: (runId: string) => void;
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

  const isEnabled =
    enabled ??
    (fetchImpl !== undefined ||
      (parentTeamsActivityById === undefined && parentCollaborationGraph === undefined));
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

  const evictRun = useCallback((runId: string): void => {
    bundleCacheRef.current.clear();
    setSnapshot((prev) => {
      if (prev === null) return null;
      const nextSessions = prev.collabSessions.filter((s) => s.collabSessionId !== runId);
      const nextActive =
        prev.activeCollabInspection?.session.collabSessionId === runId
          ? null
          : prev.activeCollabInspection;
      return {
        ...prev,
        inspectedRuns: prev.inspectedRuns.filter((b) => b.run.dagRunId !== runId),
        collabSessions: nextSessions,
        activeCollabInspection: nextActive,
      };
    });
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
    evictRun,
  };
}
