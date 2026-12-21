import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { isAbortError } from '../../../../api/gatewayErrors';
import {
  clearCeoRoomMessages,
  describeCeoRoomError,
  fetchCeoRoom,
  sendCeoRoomMessage,
  type CeoChatMessageItem,
  type CeoRoomResponse,
} from './ceoRoomClient';

const CEO_ROOM_POLL_INTERVAL_MS = 4_000;

export interface UseCeoExecutiveRoomParams {
  readonly organizationId: string;
  readonly workspaceId: string;
  readonly workspaceHostPath?: string | null | undefined;
  readonly gatewayUrl?: string | undefined;
  readonly readOnly?: boolean | undefined;
}

export interface UseCeoExecutiveRoomResult {
  readonly room: CeoRoomResponse | null;
  readonly loading: boolean;
  readonly refreshing: boolean;
  readonly sending: boolean;
  readonly clearing: boolean;
  readonly pendingUserMessage: CeoChatMessageItem | null;
  readonly loadError: string | null;
  readonly actionError: string | null;
  readonly lastSyncedAtMs: number | null;
  readonly refresh: () => void;
  readonly sendMessage: (content: string) => Promise<boolean>;
  readonly clearMessages: () => Promise<boolean>;
  readonly dismissActionError: () => void;
}

interface ScopedRoomSnapshot {
  readonly scopeKey: string;
  readonly room: CeoRoomResponse | null;
  readonly loadError: string | null;
  readonly lastSyncedAtMs: number | null;
}

interface ScopedMutationState {
  readonly scopeKey: string;
  readonly sending: boolean;
  readonly clearing: boolean;
  readonly pendingUserMessage: CeoChatMessageItem | null;
  readonly actionError: string | null;
}

interface RoomSyncState {
  pollAbort: AbortController | null;
  mutationAbort: AbortController | null;
  busy: boolean;
  mutationEpoch: number;
  scopeKey: string;
}

function buildScopeKey(organizationId: string, gatewayUrl: string | undefined): string {
  return `${organizationId}::${gatewayUrl ?? ''}`;
}

function makeOptimisticUserMessage(content: string): CeoChatMessageItem {
  return {
    message_id: `optimistic-${String(Date.now())}`,
    role: 'user',
    content,
    author_label: '오너',
    model_receipt: null,
    created_at_ms: Date.now(),
  };
}

function startMutationController(sync: RoomSyncState): AbortController {
  sync.pollAbort?.abort();
  sync.pollAbort = null;
  sync.mutationAbort?.abort();
  const controller = new AbortController();
  sync.mutationAbort = controller;
  sync.busy = true;
  sync.mutationEpoch += 1;
  return controller;
}

function finishMutationController(sync: RoomSyncState, controller: AbortController): void {
  if (sync.mutationAbort === controller) {
    sync.mutationAbort = null;
    sync.busy = false;
  }
}

function executePollFetch({
  organizationId,
  gatewayUrl,
  scopeKey,
  sync,
  setSnapshot,
  setRefreshing,
}: {
  readonly organizationId: string;
  readonly gatewayUrl: string | undefined;
  readonly scopeKey: string;
  readonly sync: RoomSyncState;
  readonly setSnapshot: Dispatch<SetStateAction<ScopedRoomSnapshot>>;
  readonly setRefreshing: Dispatch<SetStateAction<boolean>>;
}): AbortController {
  const controller = new AbortController();
  sync.pollAbort?.abort();
  sync.pollAbort = controller;
  const startedEpoch = sync.mutationEpoch;

  void fetchCeoRoom(organizationId, { gatewayUrl, signal: controller.signal })
    .then((nextRoom) => {
      if (controller.signal.aborted || sync.mutationEpoch !== startedEpoch) return;
      setSnapshot({ scopeKey, room: nextRoom, loadError: null, lastSyncedAtMs: Date.now() });
      setRefreshing(false);
    })
    .catch((error: unknown) => {
      if (isAbortError(error, controller.signal) || sync.mutationEpoch !== startedEpoch) return;
      setSnapshot((prev) => ({
        scopeKey,
        room: prev.scopeKey === scopeKey ? prev.room : null,
        loadError: describeCeoRoomError(error),
        lastSyncedAtMs: prev.scopeKey === scopeKey ? prev.lastSyncedAtMs : null,
      }));
      setRefreshing(false);
    })
    .finally(() => {
      if (sync.pollAbort === controller) sync.pollAbort = null;
    });

  return controller;
}

async function executeSendMessage({
  organizationId,
  workspaceId,
  workspaceHostPath,
  gatewayUrl,
  scopeKey,
  content,
  sync,
  setSnapshot,
  setMutation,
}: {
  readonly organizationId: string;
  readonly workspaceId: string;
  readonly workspaceHostPath: string | null | undefined;
  readonly gatewayUrl: string | undefined;
  readonly scopeKey: string;
  readonly content: string;
  readonly sync: RoomSyncState;
  readonly setSnapshot: Dispatch<SetStateAction<ScopedRoomSnapshot>>;
  readonly setMutation: Dispatch<SetStateAction<ScopedMutationState>>;
}): Promise<boolean> {
  const controller = startMutationController(sync);
  setMutation({
    scopeKey,
    sending: true,
    clearing: false,
    pendingUserMessage: makeOptimisticUserMessage(content),
    actionError: null,
  });

  try {
    const updatedRoom = await sendCeoRoomMessage(
      organizationId,
      {
        workspace_id: workspaceId,
        ...(workspaceHostPath !== undefined ? { workspace_path: workspaceHostPath } : {}),
        content,
      },
      { gatewayUrl, signal: controller.signal },
    );
    if (controller.signal.aborted || sync.scopeKey !== scopeKey) return false;
    setSnapshot({ scopeKey, room: updatedRoom, loadError: null, lastSyncedAtMs: Date.now() });
    setMutation({
      scopeKey,
      sending: false,
      clearing: false,
      pendingUserMessage: null,
      actionError: null,
    });
    return true;
  } catch (error: unknown) {
    if (isAbortError(error, controller.signal) || sync.scopeKey !== scopeKey) return false;
    setMutation({
      scopeKey,
      sending: false,
      clearing: false,
      pendingUserMessage: null,
      actionError: describeCeoRoomError(error),
    });
    return false;
  } finally {
    finishMutationController(sync, controller);
  }
}

async function executeClearMessages({
  organizationId,
  gatewayUrl,
  scopeKey,
  sync,
  setSnapshot,
  setMutation,
}: {
  readonly organizationId: string;
  readonly gatewayUrl: string | undefined;
  readonly scopeKey: string;
  readonly sync: RoomSyncState;
  readonly setSnapshot: Dispatch<SetStateAction<ScopedRoomSnapshot>>;
  readonly setMutation: Dispatch<SetStateAction<ScopedMutationState>>;
}): Promise<boolean> {
  const controller = startMutationController(sync);
  setMutation({
    scopeKey,
    sending: false,
    clearing: true,
    pendingUserMessage: null,
    actionError: null,
  });

  try {
    await clearCeoRoomMessages(organizationId, { gatewayUrl, signal: controller.signal });
    if (controller.signal.aborted || sync.scopeKey !== scopeKey) return false;
    setSnapshot((prev) =>
      prev.scopeKey === scopeKey && prev.room !== null
        ? { scopeKey, room: { ...prev.room, messages: [] }, loadError: null, lastSyncedAtMs: Date.now() }
        : prev,
    );
    setMutation({
      scopeKey,
      sending: false,
      clearing: false,
      pendingUserMessage: null,
      actionError: null,
    });
    return true;
  } catch (error: unknown) {
    if (isAbortError(error, controller.signal) || sync.scopeKey !== scopeKey) return false;
    setMutation({
      scopeKey,
      sending: false,
      clearing: false,
      pendingUserMessage: null,
      actionError: describeCeoRoomError(error),
    });
    return false;
  } finally {
    finishMutationController(sync, controller);
  }
}

export function useCeoExecutiveRoom({
  organizationId,
  workspaceId,
  workspaceHostPath,
  gatewayUrl,
  readOnly = false,
}: UseCeoExecutiveRoomParams): UseCeoExecutiveRoomResult {
  const scopeKey = buildScopeKey(organizationId, gatewayUrl);
  const [snapshot, setSnapshot] = useState<ScopedRoomSnapshot>({
    scopeKey,
    room: null,
    loadError: null,
    lastSyncedAtMs: null,
  });
  const [mutation, setMutation] = useState<ScopedMutationState>({
    scopeKey,
    sending: false,
    clearing: false,
    pendingUserMessage: null,
    actionError: null,
  });
  const [refreshTick, setRefreshTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const syncRef = useRef<RoomSyncState>({
    pollAbort: null,
    mutationAbort: null,
    busy: false,
    mutationEpoch: 0,
    scopeKey,
  });

  useEffect(() => {
    syncRef.current.scopeKey = scopeKey;
  }, [scopeKey]);

  useEffect(() => {
    const sync = syncRef.current;
    const controller = executePollFetch({
      organizationId,
      gatewayUrl,
      scopeKey,
      sync,
      setSnapshot,
      setRefreshing,
    });
    return () => {
      controller.abort();
      if (sync.pollAbort === controller) sync.pollAbort = null;
    };
  }, [organizationId, gatewayUrl, scopeKey, refreshTick]);

  useEffect(() => {
    const timer = globalThis.setInterval(() => {
      const sync = syncRef.current;
      if (sync.busy || sync.pollAbort !== null) return;
      setRefreshTick((prev) => prev + 1);
    }, CEO_ROOM_POLL_INTERVAL_MS);
    return () => {
      globalThis.clearInterval(timer);
    };
  }, [scopeKey]);

  useEffect(() => () => {
    const sync = syncRef.current;
    sync.mutationAbort?.abort();
    sync.mutationAbort = null;
    sync.busy = false;
  }, [scopeKey]);

  const refresh = useCallback((): void => {
    if (syncRef.current.busy) return;
    setRefreshing(true);
    setRefreshTick((prev) => prev + 1);
  }, []);

  const dismissActionError = useCallback((): void => {
    setMutation((prev) => (prev.scopeKey === scopeKey ? { ...prev, actionError: null } : prev));
  }, [scopeKey]);

  const sendMessage = useCallback(
    (rawContent: string): Promise<boolean> => {
      const content = rawContent.trim();
      if (content.length === 0 || readOnly || syncRef.current.busy) return Promise.resolve(false);
      return executeSendMessage({
        organizationId,
        workspaceId,
        workspaceHostPath,
        gatewayUrl,
        scopeKey,
        content,
        sync: syncRef.current,
        setSnapshot,
        setMutation,
      });
    },
    [organizationId, workspaceId, workspaceHostPath, gatewayUrl, readOnly, scopeKey],
  );

  const clearMessages = useCallback((): Promise<boolean> => {
    if (readOnly || syncRef.current.busy) return Promise.resolve(false);
    return executeClearMessages({
      organizationId,
      gatewayUrl,
      scopeKey,
      sync: syncRef.current,
      setSnapshot,
      setMutation,
    });
  }, [organizationId, gatewayUrl, readOnly, scopeKey]);

  const activeSnapshot = snapshot.scopeKey === scopeKey ? snapshot : null;
  const activeMutation = mutation.scopeKey === scopeKey ? mutation : null;
  const room = activeSnapshot?.room ?? null;
  const loadError = activeSnapshot?.loadError ?? null;

  return {
    room,
    loading: room === null && loadError === null,
    refreshing: refreshing && room !== null,
    sending: activeMutation?.sending ?? false,
    clearing: activeMutation?.clearing ?? false,
    pendingUserMessage: activeMutation?.pendingUserMessage ?? null,
    loadError,
    actionError: activeMutation?.actionError ?? null,
    lastSyncedAtMs: activeSnapshot?.lastSyncedAtMs ?? null,
    refresh,
    sendMessage,
    clearMessages,
    dismissActionError,
  };
}
