import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { WireDecodeError } from '../../shared/decode';
import type { GatewayClient } from '../api/gatewayClient';
import type { ProjectSituationBoardResponse } from '../api/situationBoardTypes';
import type { OrchestrationRealtimeEvent } from '../api/types';
import type { GatewayOnlineStatus } from '../app/ownerDecisionInboxState';
import { useSkipInitialFetch } from '../config/bootstrapPolicy';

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
  readonly activeControllerRef: RefObject<AbortController | null>;
  readonly executeRead: () => Promise<void>;
  readonly onCancelInFlight: () => void;
}): void {
  const {
    enabled,
    projectId,
    activeControllerRef,
    executeRead,
    onCancelInFlight,
  } = params;
  useEffect(() => {
    if (!enabled || projectId === null) {
      activeControllerRef.current?.abort();
      activeControllerRef.current = null;
      onCancelInFlight();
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
      } else {
        if (timerId !== null) clearInterval(timerId);
        timerId = null;
        activeControllerRef.current?.abort();
        activeControllerRef.current = null;
        onCancelInFlight();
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
  }, [enabled, projectId, activeControllerRef, executeRead, onCancelInFlight]);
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
  const skipInitialFetch = useSkipInitialFetch();
  const { client, projectId, workspaceId, active, gatewayHealth, realtimeLastEvent } = params;
  const [state, setState] = useState<ProjectSituationBoardState>(() =>
    initialStateFor({ projectId, active, gatewayHealth, skipInitialFetch }),
  );
  // A project can adopt a different workspace without changing its project ID.
  const [seenScope, setSeenScope] = useState({ projectId, workspaceId });
  if (seenScope.projectId !== projectId || seenScope.workspaceId !== workspaceId) {
    setSeenScope({ projectId, workspaceId });
    setState(initialStateFor({ projectId, active, gatewayHealth, skipInitialFetch }));
  }

  const activeControllerRef = useRef<AbortController | null>(null);
  const executeRead = useCallback(async (): Promise<void> => {
    if (!active || projectId === null || workspaceId === null || gatewayHealth !== 'online') return;
    activeControllerRef.current?.abort();
    const controller = new AbortController();
    activeControllerRef.current = controller;
    setState((prev) =>
      prev.board !== null
        ? { ...prev, isRefreshing: true }
        : { status: 'loading', board: null, errorMessage: null, lastFetchedAtMs: prev.lastFetchedAtMs, isRefreshing: true },
    );

    try {
      const board = await client.getProjectSituationBoard(projectId, controller.signal);
      if (controller.signal.aborted) return;
      if (board.workspaceId !== workspaceId) {
        throw new WireDecodeError('situationBoard.workspaceId', 'workspace changed since project selection');
      }
      setState({
        status: 'ready',
        board,
        errorMessage: null,
        lastFetchedAtMs: Date.now(),
        isRefreshing: false,
      });
    } catch (error: unknown) {
      if (isAbortFailure(error, controller.signal)) return;
      const message = error instanceof Error ? error.message : String(error);
      setState((prev) => ({
        status: 'error',
        board: prev.board,
        errorMessage: message,
        lastFetchedAtMs: prev.lastFetchedAtMs,
        isRefreshing: false,
      }));
    }
  }, [active, client, gatewayHealth, projectId, workspaceId]);

  const clearRefreshing = useCallback((): void => {
    setState((prev) => (prev.isRefreshing ? { ...prev, isRefreshing: false } : prev));
  }, []);

  const canFetch = active && gatewayHealth === 'online' && projectId !== null && workspaceId !== null;
  const pollingEnabled = canFetch && !skipInitialFetch;

  useBoardVisibilityPolling({
    enabled: pollingEnabled,
    projectId,
    activeControllerRef,
    executeRead,
    onCancelInFlight: clearRefreshing,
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
