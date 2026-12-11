import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { GatewayClient } from '../api/gatewayClient';
import type { ProjectSituationBoardResponse } from '../api/situationBoardTypes';
import type { OrchestrationRealtimeEvent } from '../api/types';
import type { GatewayOnlineStatus } from '../app/ownerDecisionInboxState';

const BOARD_POLL_INTERVAL_MS = 15_000;
const REALTIME_DEBOUNCE_MS = 1_000;

export type SituationBoardClient = Pick<GatewayClient, 'getProjectSituationBoard'>;

export type SituationBoardStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface ProjectSituationBoardState {
  readonly status: SituationBoardStatus;
  readonly board: ProjectSituationBoardResponse | null;
  readonly errorMessage: string | null;
  readonly lastFetchedAtMs: number | null;
  readonly isRefreshing: boolean;
}

export interface ProjectSituationBoardController extends ProjectSituationBoardState {
  readonly refresh: () => Promise<void>;
}

export interface UseProjectSituationBoardParams {
  readonly client: SituationBoardClient;
  readonly projectId: string | null;
  readonly workspaceId: string | null;
  readonly active: boolean;
  readonly gatewayHealth: GatewayOnlineStatus;
  readonly realtimeLastEvent: OrchestrationRealtimeEvent | null;
  readonly skipInitialFetch?: boolean | undefined;
}

const IDLE_STATE: ProjectSituationBoardState = {
  status: 'idle',
  board: null,
  errorMessage: null,
  lastFetchedAtMs: null,
  isRefreshing: false,
};

function initialStateFor(params: {
  readonly projectId: string | null;
  readonly active: boolean;
  readonly gatewayHealth: GatewayOnlineStatus;
  readonly skipInitialFetch?: boolean | undefined;
}): ProjectSituationBoardState {
  if (
    params.projectId !== null &&
    params.active &&
    params.gatewayHealth === 'online' &&
    params.skipInitialFetch !== true
  ) {
    return {
      status: 'loading',
      board: null,
      errorMessage: null,
      lastFetchedAtMs: null,
      isRefreshing: false,
    };
  }
  return IDLE_STATE;
}

function isAbortFailure(error: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true;
  return (
    (error instanceof Error || (typeof DOMException !== 'undefined' && error instanceof DOMException)) &&
    error.name === 'AbortError'
  );
}

function isDocumentVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState === 'visible';
}

function realtimeEventFingerprint(event: OrchestrationRealtimeEvent | null): string | null {
  if (event === null) return null;
  return `${String(event.epoch)}:${String(event.sequence)}:${event.resourceId}:${String(event.resourceRevision)}`;
}

function useBoardVisibilityPolling(params: {
  readonly enabled: boolean;
  readonly projectId: string | null;
  readonly seqRef: RefObject<number>;
  readonly minValidSeqRef: RefObject<number>;
  readonly activeControllerRef: RefObject<AbortController | null>;
  readonly executeRead: () => Promise<void>;
}): void {
  const { enabled, projectId, seqRef, minValidSeqRef, activeControllerRef, executeRead } = params;
  useEffect(() => {
    if (!enabled || projectId === null) {
      minValidSeqRef.current = seqRef.current;
      activeControllerRef.current?.abort();
      activeControllerRef.current = null;
      return;
    }
    let timerId: ReturnType<typeof setInterval> | null = null;
    const startIfVisible = (): void => {
      if (!isDocumentVisible()) return;
      void executeRead();
      if (timerId === null) {
        timerId = setInterval(() => {
          if (isDocumentVisible()) void executeRead();
        }, BOARD_POLL_INTERVAL_MS);
      }
    };
    const onVisibility = (): void => {
      if (isDocumentVisible()) {
        startIfVisible();
      } else if (timerId !== null) {
        clearInterval(timerId);
        timerId = null;
      }
    };
    startIfVisible();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    return () => {
      if (timerId !== null) clearInterval(timerId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
      activeControllerRef.current?.abort();
      activeControllerRef.current = null;
    };
  }, [enabled, projectId, seqRef, minValidSeqRef, activeControllerRef, executeRead]);
}

function useBoardRealtimeDebounce(params: {
  readonly enabled: boolean;
  readonly projectId: string | null;
  readonly workspaceId: string | null;
  readonly realtimeLastEvent: OrchestrationRealtimeEvent | null;
  readonly executeRead: () => Promise<void>;
}): void {
  const { enabled, projectId, workspaceId, realtimeLastEvent, executeRead } = params;
  const scopeKey = `${projectId ?? ''}::${workspaceId ?? ''}::${enabled ? '1' : '0'}`;
  const latestEventRef = useRef<OrchestrationRealtimeEvent | null>(realtimeLastEvent);
  const lastEventKeyRef = useRef<string | null>(realtimeEventFingerprint(realtimeLastEvent));
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    latestEventRef.current = realtimeLastEvent;
  });

  useEffect(() => {
    lastEventKeyRef.current = realtimeEventFingerprint(latestEventRef.current);
    return () => {
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [scopeKey]);

  useEffect(() => {
    if (!enabled || projectId === null || workspaceId === null || realtimeLastEvent === null) {
      return;
    }
    const eventWorkspace = realtimeLastEvent.workspaceId;
    if (eventWorkspace === null || eventWorkspace.toLowerCase() !== workspaceId.toLowerCase()) {
      return;
    }
    const currentKey = realtimeEventFingerprint(realtimeLastEvent);
    if (currentKey === null || currentKey === lastEventKeyRef.current) {
      return;
    }
    lastEventKeyRef.current = currentKey;
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      if (isDocumentVisible()) {
        void executeRead();
      }
    }, REALTIME_DEBOUNCE_MS);
  }, [enabled, projectId, workspaceId, realtimeLastEvent, executeRead]);
}

export function useProjectSituationBoard(
  params: UseProjectSituationBoardParams,
): ProjectSituationBoardController {
  const { client, projectId, workspaceId, active, gatewayHealth, realtimeLastEvent, skipInitialFetch } = params;
  const [state, setState] = useState<ProjectSituationBoardState>(() =>
    initialStateFor({ projectId, active, gatewayHealth, skipInitialFetch }),
  );
  const [seenProjectId, setSeenProjectId] = useState<string | null>(projectId);
  if (seenProjectId !== projectId) {
    setSeenProjectId(projectId);
    setState(initialStateFor({ projectId, active, gatewayHealth, skipInitialFetch }));
  }

  const seqRef = useRef(0);
  const minValidSeqRef = useRef(0);
  const activeControllerRef = useRef<AbortController | null>(null);
  const projectIdRef = useRef(projectId);
  const gatewayHealthRef = useRef(gatewayHealth);

  useEffect(() => {
    projectIdRef.current = projectId;
    gatewayHealthRef.current = gatewayHealth;
  });

  useEffect(() => {
    minValidSeqRef.current = seqRef.current;
    activeControllerRef.current?.abort();
    activeControllerRef.current = null;
  }, [projectId]);

  const executeRead = useCallback(async (): Promise<void> => {
    const readRuntime = (): { readonly currentProjectId: string | null; readonly online: boolean } => ({
      currentProjectId: projectIdRef.current,
      online: gatewayHealthRef.current === 'online',
    });
    const start = readRuntime();
    if (start.currentProjectId === null || !start.online) return;
    const targetProjectId = start.currentProjectId;

    activeControllerRef.current?.abort();
    const controller = new AbortController();
    activeControllerRef.current = controller;
    const readSeq = ++seqRef.current;

    const isStale = (): boolean => {
      const latest = readRuntime();
      return (
        controller.signal.aborted ||
        !latest.online ||
        latest.currentProjectId !== targetProjectId ||
        readSeq !== seqRef.current ||
        readSeq <= minValidSeqRef.current
      );
    };

    setState((prev) =>
      prev.board !== null
        ? { ...prev, isRefreshing: true }
        : { status: 'loading', board: null, errorMessage: null, lastFetchedAtMs: prev.lastFetchedAtMs, isRefreshing: true },
    );

    try {
      const board = await client.getProjectSituationBoard(targetProjectId, controller.signal);
      if (isStale()) return;
      setState({
        status: 'ready',
        board,
        errorMessage: null,
        lastFetchedAtMs: Date.now(),
        isRefreshing: false,
      });
    } catch (error: unknown) {
      if (isStale() || isAbortFailure(error, controller.signal)) return;
      const message = error instanceof Error ? error.message : String(error);
      setState((prev) => ({
        status: 'error',
        board: prev.board,
        errorMessage: message,
        lastFetchedAtMs: prev.lastFetchedAtMs,
        isRefreshing: false,
      }));
    }
  }, [client]);

  const pollingEnabled = active && gatewayHealth === 'online' && projectId !== null && skipInitialFetch !== true;

  useBoardVisibilityPolling({
    enabled: pollingEnabled,
    projectId,
    seqRef,
    minValidSeqRef,
    activeControllerRef,
    executeRead,
  });

  useBoardRealtimeDebounce({
    enabled: pollingEnabled,
    projectId,
    workspaceId,
    realtimeLastEvent,
    executeRead,
  });

  return {
    ...state,
    refresh: executeRead,
  };
}
