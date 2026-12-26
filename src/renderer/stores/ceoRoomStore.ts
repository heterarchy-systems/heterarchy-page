/**
 * Persistent external CEO Executive Room store (`useSyncExternalStore` compatible).
 *
 * Guarantees:
 * - Keyed by `${organizationId}::${gatewayUrl}` so switching organization tabs or routes
 *   never aborts an in-flight CEO SSE streaming turn or drops partial prose / MCP mount proof.
 * - Unmounting `<CeoExecutiveRoomTab />` ONLY stops the 4s background poll (`stopPoll`);
 *   only explicit user cancellation (`abortSend`) aborts `activeController`.
 */

import {
  clearCeoRoomMessages,
  describeCeoRoomError,
  fetchCeoRoom,
  streamCeoRoomMessage,
  type CeoChatMessageItem,
  type CeoRoomClientOptions,
  type CeoRoomResponse,
  type CeoRoomStreamCallbacks,
  type SendCeoRoomMessageBody,
} from '../api/ceoRoomClient';
import { isAbortError } from '../api/gatewayErrors';
import type { ChatLiveStatusView, ConsoleChatLiveEvent } from '../api/types/consoleChat';
import type { McpLiveCallEntry, MountedMcpReceiptItem } from '../api/types/mcpReceipt';

export interface CeoRoomStoreEntry {
  readonly room: CeoRoomResponse | null;
  readonly loadError: string | null;
  readonly lastSyncedAtMs: number | null;
  readonly refreshing: boolean;
  readonly sending: boolean;
  readonly clearing: boolean;
  readonly pendingUserMessage: CeoChatMessageItem | null;
  readonly liveStatus: ChatLiveStatusView | null;
  readonly liveMountedMcpServers: readonly MountedMcpReceiptItem[];
  readonly liveMcpCalls: readonly McpLiveCallEntry[];
  readonly actionError: string | null;
  readonly draft: string;
}

export interface CeoRoomStoreSnapshot {
  readonly entries: ReadonlyMap<string, CeoRoomStoreEntry>;
  readonly version: number;
}

export interface CeoRoomTransport {
  readonly fetchRoom: (
    organizationId: string,
    options?: CeoRoomClientOptions,
  ) => Promise<CeoRoomResponse>;
  readonly streamMessage: (
    organizationId: string,
    body: SendCeoRoomMessageBody,
    callbacks?: CeoRoomStreamCallbacks,
    options?: CeoRoomClientOptions,
  ) => Promise<CeoRoomResponse>;
  readonly clearMessages: (
    organizationId: string,
    options?: CeoRoomClientOptions,
  ) => Promise<unknown>;
}

interface InternalRoomControllers {
  pollController: AbortController | null;
  activeController: AbortController | null;
  mutationEpoch: number;
}

export const EMPTY_CEO_ROOM_ENTRY: CeoRoomStoreEntry = {
  room: null,
  loadError: null,
  lastSyncedAtMs: null,
  refreshing: false,
  sending: false,
  clearing: false,
  pendingUserMessage: null,
  liveStatus: null,
  liveMountedMcpServers: [],
  liveMcpCalls: [],
  actionError: null,
  draft: '',
};

const DEFAULT_TRANSPORT: CeoRoomTransport = {
  fetchRoom: fetchCeoRoom,
  streamMessage: streamCeoRoomMessage,
  clearMessages: clearCeoRoomMessages,
};

export function buildCeoRoomScopeKey(
  organizationId: string,
  gatewayUrl: string | undefined,
): string {
  return `${organizationId}::${gatewayUrl ?? ''}`;
}

function makeOptimisticUserMessage(content: string): CeoChatMessageItem {
  return {
    message_id: `optimistic-${String(Date.now())}`,
    role: 'user',
    content,
    author_label: '오너',
    model_receipt: null,
    mcp_receipt: null,
    created_at_ms: Date.now(),
  };
}

function mergeLiveEventIntoStatus(
  previous: ChatLiveStatusView | null,
  event: ConsoleChatLiveEvent,
): ChatLiveStatusView {
  const nextPreview =
    event.textPreview !== null && event.textPreview.trim().length > 0
      ? event.textPreview
      : (previous?.textPreview ?? null);
  return {
    actionLabel: event.actionLabel,
    detail: event.detail,
    textPreview: nextPreview,
  };
}

function toLiveMcpCall(event: ConsoleChatLiveEvent): McpLiveCallEntry {
  return {
    sequence: event.sequence,
    eventType: event.eventType,
    itemType: event.itemType,
    status: event.status,
    actionLabel: event.actionLabel,
    detail: event.detail,
  };
}

export class CeoRoomStore {
  private entries = new Map<string, CeoRoomStoreEntry>();
  private readonly controllers = new Map<string, InternalRoomControllers>();
  private readonly listeners = new Set<() => void>();
  private snapshot: CeoRoomStoreSnapshot = { entries: this.entries, version: 0 };
  private readonly transport: CeoRoomTransport;

  public constructor(transport: CeoRoomTransport = DEFAULT_TRANSPORT) {
    this.transport = transport;
  }

  public getSnapshot = (): CeoRoomStoreSnapshot => this.snapshot;

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public getEntry(scopeKey: string): CeoRoomStoreEntry {
    return this.entries.get(scopeKey) ?? EMPTY_CEO_ROOM_ENTRY;
  }

  public isBusy(scopeKey: string): boolean {
    const entry = this.getEntry(scopeKey);
    return entry.sending || entry.clearing;
  }

  public hasActivePoll(scopeKey: string): boolean {
    return this.controllers.get(scopeKey)?.pollController !== null &&
      this.controllers.get(scopeKey)?.pollController !== undefined;
  }

  public setDraft(scopeKey: string, nextDraft: string): void {
    const current = this.getEntry(scopeKey);
    if (current.draft === nextDraft) return;
    this.updateEntry(scopeKey, { draft: nextDraft });
  }

  public dismissActionError(scopeKey: string): void {
    const current = this.getEntry(scopeKey);
    if (current.actionError === null) return;
    this.updateEntry(scopeKey, { actionError: null });
  }

  /** Stops only background polling for `scopeKey`; NEVER aborts in-flight send/stream turns. */
  public stopPoll(scopeKey: string): void {
    const ctrl = this.controllers.get(scopeKey);
    if (ctrl?.pollController !== null && ctrl?.pollController !== undefined) {
      ctrl.pollController.abort();
      ctrl.pollController = null;
    }
  }

  public pollRoom(params: {
    readonly organizationId: string;
    readonly gatewayUrl?: string | undefined;
    readonly manual?: boolean | undefined;
  }): void {
    const scopeKey = buildCeoRoomScopeKey(params.organizationId, params.gatewayUrl);
    if (this.isBusy(scopeKey)) return;
    const ctrl = this.ensureControllers(scopeKey);
    ctrl.pollController?.abort();
    const pollController = new AbortController();
    ctrl.pollController = pollController;
    const startedEpoch = ctrl.mutationEpoch;
    if (params.manual === true) {
      this.updateEntry(scopeKey, { refreshing: true });
    }

    void this.transport
      .fetchRoom(params.organizationId, {
        gatewayUrl: params.gatewayUrl,
        signal: pollController.signal,
      })
      .then((nextRoom) => {
        if (pollController.signal.aborted || ctrl.mutationEpoch !== startedEpoch) return;
        this.updateEntry(scopeKey, {
          room: nextRoom,
          loadError: null,
          lastSyncedAtMs: Date.now(),
          refreshing: false,
        });
      })
      .catch((error: unknown) => {
        if (isAbortError(error, pollController.signal) || ctrl.mutationEpoch !== startedEpoch) {
          return;
        }
        this.updateEntry(scopeKey, {
          loadError: describeCeoRoomError(error),
          refreshing: false,
        });
      })
      .finally(() => {
        if (ctrl.pollController === pollController) {
          ctrl.pollController = null;
        }
      });
  }

  public async sendMessage(params: {
    readonly organizationId: string;
    readonly workspaceId: string;
    readonly workspaceHostPath?: string | null | undefined;
    readonly gatewayUrl?: string | undefined;
    readonly content: string;
  }): Promise<boolean> {
    const trimmed = params.content.trim();
    const scopeKey = buildCeoRoomScopeKey(params.organizationId, params.gatewayUrl);
    if (trimmed.length === 0 || this.isBusy(scopeKey)) return false;

    const ctrl = this.beginMutation(scopeKey);
    const activeController = ctrl.activeController;
    if (activeController === null) return false;

    this.updateEntry(scopeKey, {
      sending: true,
      clearing: false,
      pendingUserMessage: makeOptimisticUserMessage(trimmed),
      liveStatus: { actionLabel: '연결 준비 중', detail: null, textPreview: null },
      liveMountedMcpServers: [],
      liveMcpCalls: [],
      actionError: null,
    });

    try {
      const updatedRoom = await this.transport.streamMessage(
        params.organizationId,
        {
          workspace_id: params.workspaceId,
          ...(params.workspaceHostPath !== undefined
            ? { workspace_path: params.workspaceHostPath }
            : {}),
          content: trimmed,
        },
        {
          onStarted: (started) => {
            if (ctrl.activeController !== activeController) return;
            this.updateEntry(scopeKey, {
              liveMountedMcpServers: started.mounted_mcp_servers,
            });
          },
          onLiveEvent: (event) => {
            if (ctrl.activeController !== activeController) return;
            const current = this.getEntry(scopeKey);
            const nextCalls =
              event.eventType === 'mcp_bridge'
                ? [...current.liveMcpCalls, toLiveMcpCall(event)]
                : current.liveMcpCalls;
            this.updateEntry(scopeKey, {
              liveStatus: mergeLiveEventIntoStatus(current.liveStatus, event),
              liveMcpCalls: nextCalls,
            });
          },
        },
        { gatewayUrl: params.gatewayUrl, signal: activeController.signal },
      );
      if (ctrl.activeController !== activeController || activeController.signal.aborted) {
        return false;
      }
      this.updateEntry(scopeKey, {
        room: updatedRoom,
        loadError: null,
        lastSyncedAtMs: Date.now(),
        sending: false,
        clearing: false,
        pendingUserMessage: null,
        liveStatus: null,
        liveMountedMcpServers: [],
        liveMcpCalls: [],
        actionError: null,
      });
      return true;
    } catch (error: unknown) {
      if (ctrl.activeController !== activeController || isAbortError(error, activeController.signal)) {
        return false;
      }
      this.updateEntry(scopeKey, {
        sending: false,
        clearing: false,
        pendingUserMessage: null,
        liveStatus: null,
        liveMountedMcpServers: [],
        liveMcpCalls: [],
        actionError: describeCeoRoomError(error),
      });
      return false;
    } finally {
      if (ctrl.activeController === activeController) {
        ctrl.activeController = null;
      }
    }
  }

  /** Intentional user cancellation of an in-flight CEO streaming turn. */
  public abortSend(scopeKey: string): void {
    const ctrl = this.controllers.get(scopeKey);
    if (ctrl?.activeController !== null && ctrl?.activeController !== undefined) {
      ctrl.activeController.abort();
      ctrl.activeController = null;
      ctrl.mutationEpoch += 1;
    }
    const current = this.getEntry(scopeKey);
    if (!current.sending) return;
    this.updateEntry(scopeKey, {
      sending: false,
      pendingUserMessage: null,
      liveStatus: null,
      liveMountedMcpServers: [],
      liveMcpCalls: [],
    });
  }

  public async clearMessages(params: {
    readonly organizationId: string;
    readonly gatewayUrl?: string | undefined;
  }): Promise<boolean> {
    const scopeKey = buildCeoRoomScopeKey(params.organizationId, params.gatewayUrl);
    if (this.isBusy(scopeKey)) return false;

    const ctrl = this.beginMutation(scopeKey);
    const activeController = ctrl.activeController;
    if (activeController === null) return false;

    this.updateEntry(scopeKey, {
      sending: false,
      clearing: true,
      pendingUserMessage: null,
      liveStatus: null,
      actionError: null,
    });

    try {
      await this.transport.clearMessages(params.organizationId, {
        gatewayUrl: params.gatewayUrl,
        signal: activeController.signal,
      });
      if (ctrl.activeController !== activeController || activeController.signal.aborted) {
        return false;
      }
      const prev = this.getEntry(scopeKey);
      this.updateEntry(scopeKey, {
        room: prev.room !== null ? { ...prev.room, messages: [] } : null,
        loadError: null,
        lastSyncedAtMs: Date.now(),
        sending: false,
        clearing: false,
        pendingUserMessage: null,
        liveStatus: null,
        actionError: null,
      });
      return true;
    } catch (error: unknown) {
      if (ctrl.activeController !== activeController || isAbortError(error, activeController.signal)) {
        return false;
      }
      this.updateEntry(scopeKey, {
        sending: false,
        clearing: false,
        pendingUserMessage: null,
        liveStatus: null,
        actionError: describeCeoRoomError(error),
      });
      return false;
    } finally {
      if (ctrl.activeController === activeController) {
        ctrl.activeController = null;
      }
    }
  }

  public evictOrganization(organizationId: string): void {
    const prefix = `${organizationId}::`;
    let changed = false;
    for (const [key, ctrl] of Array.from(this.controllers.entries())) {
      if (!key.startsWith(prefix)) continue;
      ctrl.pollController?.abort();
      ctrl.activeController?.abort();
      this.controllers.delete(key);
      changed = true;
    }
    const nextEntries = new Map(this.entries);
    for (const key of Array.from(nextEntries.keys())) {
      if (!key.startsWith(prefix)) continue;
      nextEntries.delete(key);
      changed = true;
    }
    if (!changed) return;
    this.entries = nextEntries;
    this.emit();
  }

  private ensureControllers(scopeKey: string): InternalRoomControllers {
    let ctrl = this.controllers.get(scopeKey);
    if (ctrl === undefined) {
      ctrl = { pollController: null, activeController: null, mutationEpoch: 0 };
      this.controllers.set(scopeKey, ctrl);
    }
    return ctrl;
  }

  private beginMutation(scopeKey: string): InternalRoomControllers {
    const ctrl = this.ensureControllers(scopeKey);
    ctrl.pollController?.abort();
    ctrl.pollController = null;
    ctrl.activeController?.abort();
    ctrl.activeController = new AbortController();
    ctrl.mutationEpoch += 1;
    return ctrl;
  }

  private updateEntry(scopeKey: string, patch: Partial<CeoRoomStoreEntry>): void {
    const prev = this.getEntry(scopeKey);
    const next = new Map(this.entries);
    next.set(scopeKey, { ...prev, ...patch });
    this.entries = next;
    this.emit();
  }

  private emit(): void {
    this.snapshot = { entries: this.entries, version: this.snapshot.version + 1 };
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const defaultCeoRoomStore = new CeoRoomStore();
