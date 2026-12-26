import { useCallback, useEffect, useSyncExternalStore } from 'react';
import type { ChatLiveStatusView } from '../../../../api/types/consoleChat';
import type { McpLiveCallEntry, MountedMcpReceiptItem } from '../../../../api/types/mcpReceipt';
import {
  buildCeoRoomScopeKey,
  defaultCeoRoomStore,
  EMPTY_CEO_ROOM_ENTRY,
  type CeoRoomStore,
} from '../../../../stores/ceoRoomStore';
import type { CeoChatMessageItem, CeoRoomResponse } from './ceoRoomClient';

const CEO_ROOM_POLL_INTERVAL_MS = 4_000;

export interface UseCeoExecutiveRoomParams {
  readonly organizationId: string;
  readonly workspaceId: string;
  readonly workspaceHostPath?: string | null | undefined;
  readonly gatewayUrl?: string | undefined;
  readonly readOnly?: boolean | undefined;
  readonly store?: CeoRoomStore | undefined;
}

export interface UseCeoExecutiveRoomResult {
  readonly room: CeoRoomResponse | null;
  readonly loading: boolean;
  readonly refreshing: boolean;
  readonly sending: boolean;
  readonly clearing: boolean;
  readonly pendingUserMessage: CeoChatMessageItem | null;
  readonly liveStatus: ChatLiveStatusView | null;
  readonly liveMountedMcpServers: readonly MountedMcpReceiptItem[];
  readonly liveMcpCalls: readonly McpLiveCallEntry[];
  readonly loadError: string | null;
  readonly actionError: string | null;
  readonly lastSyncedAtMs: number | null;
  readonly draft: string;
  readonly setDraft: (nextDraft: string) => void;
  readonly refresh: () => void;
  readonly sendMessage: (content: string) => Promise<boolean>;
  readonly abortSend: () => void;
  readonly clearMessages: () => Promise<boolean>;
  readonly dismissActionError: () => void;
}

export function useCeoExecutiveRoom({
  organizationId,
  workspaceId,
  workspaceHostPath,
  gatewayUrl,
  readOnly = false,
  store = defaultCeoRoomStore,
}: UseCeoExecutiveRoomParams): UseCeoExecutiveRoomResult {
  const scopeKey = buildCeoRoomScopeKey(organizationId, gatewayUrl);
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const entry = snapshot.entries.get(scopeKey) ?? EMPTY_CEO_ROOM_ENTRY;

  useEffect(() => {
    store.pollRoom({ organizationId, gatewayUrl });
    const timer = globalThis.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (store.isBusy(scopeKey) || store.hasActivePoll(scopeKey)) return;
      store.pollRoom({ organizationId, gatewayUrl });
    }, CEO_ROOM_POLL_INTERVAL_MS);

    return () => {
      globalThis.clearInterval(timer);
      // Only stop background polling on unmount — NEVER abort an active CEO streaming turn.
      store.stopPoll(scopeKey);
    };
  }, [store, organizationId, gatewayUrl, scopeKey]);

  const refresh = useCallback((): void => {
    if (store.isBusy(scopeKey)) return;
    store.pollRoom({ organizationId, gatewayUrl, manual: true });
  }, [store, organizationId, gatewayUrl, scopeKey]);

  const setDraft = useCallback(
    (nextDraft: string): void => {
      store.setDraft(scopeKey, nextDraft);
    },
    [store, scopeKey],
  );

  const dismissActionError = useCallback((): void => {
    store.dismissActionError(scopeKey);
  }, [store, scopeKey]);

  const sendMessage = useCallback(
    (rawContent: string): Promise<boolean> => {
      if (readOnly) return Promise.resolve(false);
      return store.sendMessage({
        organizationId,
        workspaceId,
        workspaceHostPath,
        gatewayUrl,
        content: rawContent,
      });
    },
    [store, organizationId, workspaceId, workspaceHostPath, gatewayUrl, readOnly],
  );

  const abortSend = useCallback((): void => {
    store.abortSend(scopeKey);
  }, [store, scopeKey]);

  const clearMessages = useCallback((): Promise<boolean> => {
    if (readOnly) return Promise.resolve(false);
    return store.clearMessages({ organizationId, gatewayUrl });
  }, [store, organizationId, gatewayUrl, readOnly]);

  return {
    room: entry.room,
    loading: entry.room === null && entry.loadError === null,
    refreshing: entry.refreshing && entry.room !== null,
    sending: entry.sending,
    clearing: entry.clearing,
    pendingUserMessage: entry.pendingUserMessage,
    liveStatus: entry.liveStatus,
    liveMountedMcpServers: entry.liveMountedMcpServers,
    liveMcpCalls: entry.liveMcpCalls,
    loadError: entry.loadError,
    actionError: entry.actionError,
    lastSyncedAtMs: entry.lastSyncedAtMs,
    draft: entry.draft,
    setDraft,
    refresh,
    sendMessage,
    abortSend,
    clearMessages,
    dismissActionError,
  };
}
