/**
 * Stateful execution snapshot stream buffer store (`0..offset` catch-up + live `delta` tail).
 *
 * Guarantees:
 * - Completed snapshots render immediately in full without re-typing.
 * - Switching away from an active node and back preserves already-buffered `0..offset`
 *   content and resumes with `?fromOffset=<offset>` rather than restarting from 0.
 * - Every stream subscription owns an `AbortController` with deterministic cleanup.
 */

import type { NodeId, SnapshotId, WorkspaceId } from '../../shared/ids';
import type { GatewayClient } from '../api/gatewayClient';
import type {
  ExecutionSnapshotFilterParams,
  LaunchLedgerStatus,
  OutputStreamFrame,
} from '../api/types';

export type StreamPhase =
  | 'catching_up'
  | 'streaming'
  | 'completed'
  | 'aborted'
  | 'error';

interface StreamBufferEntryBase {
  readonly snapshotId: SnapshotId;
  readonly workspaceId: WorkspaceId;
  readonly nodeId: NodeId | null;
  readonly text: string;
  readonly offset: number;
  readonly status: LaunchLedgerStatus;
}

export type StreamBufferEntry =
  | (StreamBufferEntryBase & {
      readonly streamPhase: 'catching_up' | 'streaming' | 'aborted';
      readonly isComplete: false;
      readonly exitCode: null;
      readonly errorMessage: null;
    })
  | (StreamBufferEntryBase & {
      readonly streamPhase: 'completed';
      readonly isComplete: true;
      readonly exitCode: number | null;
      readonly errorMessage: null;
    })
  | (StreamBufferEntryBase & {
      readonly streamPhase: 'error';
      readonly isComplete: false;
      readonly exitCode: null;
      readonly errorMessage: string;
    });

export interface StreamStoreSnapshot {
  readonly entries: ReadonlyMap<SnapshotId, StreamBufferEntry>;
  readonly nodeBindings: ReadonlyMap<NodeId, SnapshotId>;
  readonly version: number;
}

export type SnapshotStreamClient = Pick<GatewayClient, 'streamSnapshotOutput'>;

export interface OpenSnapshotStreamParams {
  readonly client: SnapshotStreamClient;
  readonly workspaceId: WorkspaceId;
  readonly snapshotId: SnapshotId;
  readonly filter: Omit<ExecutionSnapshotFilterParams, 'fromOffset'>;
  readonly nodeId?: NodeId;
}

export interface SeedCompletedSnapshotParams {
  readonly snapshotId: SnapshotId;
  readonly workspaceId: WorkspaceId;
  readonly nodeId?: NodeId;
  readonly text: string;
  readonly status?: LaunchLedgerStatus;
  readonly exitCode: number | null;
}

export interface StreamBufferStoreOptions {
  readonly maxEntries?: number | undefined;
}

const DEFAULT_MAX_BUFFER_ENTRIES = 128;

const utf8Encoder = new TextEncoder();

function utf8ByteLength(text: string): number {
  return utf8Encoder.encode(text).byteLength;
}

function isAbortError(error: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) {
    return true;
  }
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

export class StreamBufferStore {
  private entries = new Map<SnapshotId, StreamBufferEntry>();
  private nodeBindings = new Map<NodeId, SnapshotId>();
  private snapshot: StreamStoreSnapshot = {
    entries: this.entries,
    nodeBindings: this.nodeBindings,
    version: 0,
  };
  private readonly listeners = new Set<() => void>();
  private readonly activeControllers = new Map<SnapshotId, AbortController>();
  private readonly maxEntries: number;

  public constructor(options: StreamBufferStoreOptions = {}) {
    this.maxEntries = Math.max(1, options.maxEntries ?? DEFAULT_MAX_BUFFER_ENTRIES);
  }

  public getSnapshot = (): StreamStoreSnapshot => {
    return this.snapshot;
  };

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public getBuffer(snapshotId: SnapshotId): StreamBufferEntry | undefined {
    return this.entries.get(snapshotId);
  }

  public getBufferForNode(nodeId: NodeId): StreamBufferEntry | undefined {
    const snapshotId = this.nodeBindings.get(nodeId);
    if (snapshotId === undefined) {
      return undefined;
    }
    return this.entries.get(snapshotId);
  }

  public bindNodeSnapshot(nodeId: NodeId, snapshotId: SnapshotId): void {
    if (this.nodeBindings.get(nodeId) === snapshotId) {
      return;
    }
    const nextBindings = new Map(this.nodeBindings);
    nextBindings.set(nodeId, snapshotId);
    this.nodeBindings = nextBindings;
    this.emitSnapshot();
  }

  public seedCompletedBuffer(params: SeedCompletedSnapshotParams): StreamBufferEntry {
    const entry: StreamBufferEntry = {
      snapshotId: params.snapshotId,
      workspaceId: params.workspaceId,
      nodeId: params.nodeId ?? null,
      text: params.text,
      offset: utf8ByteLength(params.text),
      status: params.status ?? 'EXITED',
      isComplete: true,
      exitCode: params.exitCode,
      streamPhase: 'completed',
      errorMessage: null,
    };
    this.putEntry(entry, params.nodeId);
    return entry;
  }

  /**
   * Idempotently ensures a stream is open for `snapshotId`. Unlike `openStream`, repeated calls
   * while an active connection is already catching up or streaming for the same workspace will
   * not abort and restart the in-flight SSE stream.
   */
  public ensureStream(params: OpenSnapshotStreamParams): () => void {
    const { snapshotId, workspaceId, nodeId } = params;
    if (nodeId !== undefined) {
      this.bindNodeSnapshot(nodeId, snapshotId);
    }
    const existing = this.entries.get(snapshotId);
    if (existing?.isComplete === true) {
      return () => undefined;
    }
    if (this.activeControllers.has(snapshotId) && existing?.workspaceId === workspaceId) {
      return () => undefined;
    }
    return this.openStream(params);
  }

  public openStream(params: OpenSnapshotStreamParams): () => void {
    const { snapshotId, workspaceId, nodeId, client, filter } = params;
    if (nodeId !== undefined) {
      this.bindNodeSnapshot(nodeId, snapshotId);
    }

    const existing = this.entries.get(snapshotId);
    if (existing?.isComplete === true) {
      // Completed outputs render immediately in full without re-opening or re-typing.
      return () => undefined;
    }

    const previousController = this.activeControllers.get(snapshotId);
    if (previousController !== undefined) {
      previousController.abort();
      this.activeControllers.delete(snapshotId);
    }

    const controller = new AbortController();
    this.activeControllers.set(snapshotId, controller);

    const resumeOffset = existing?.offset ?? 0;
    const initialEntry: StreamBufferEntry = existing !== undefined
      ? {
          snapshotId: existing.snapshotId,
          workspaceId: existing.workspaceId,
          nodeId: nodeId ?? existing.nodeId,
          text: existing.text,
          offset: existing.offset,
          status: existing.status,
          isComplete: false,
          exitCode: null,
          streamPhase: 'catching_up',
          errorMessage: null,
        }
      : {
          snapshotId,
          workspaceId,
          nodeId: nodeId ?? null,
          text: '',
          offset: 0,
          status: 'PREPARED',
          isComplete: false,
          exitCode: null,
          streamPhase: 'catching_up',
          errorMessage: null,
        };
    this.putEntry(initialEntry, nodeId);

    void this.consumeOutputStream(
      client,
      workspaceId,
      snapshotId,
      { ...filter, fromOffset: resumeOffset },
      controller,
    );

    return () => {
      if (this.activeControllers.get(snapshotId) === controller) {
        this.abortSnapshot(snapshotId);
      }
    };
  }

  public applyFrame(snapshotId: SnapshotId, frame: OutputStreamFrame): StreamBufferEntry | undefined {
    const existing = this.entries.get(snapshotId);
    if (existing === undefined) {
      return undefined;
    }

    if (frame.type === 'snapshot_prefix') {
      const prefix = frame.payload;
      if (prefix.snapshotId !== snapshotId) {
        return existing;
      }
      if (prefix.workspaceId !== existing.workspaceId) {
        throw new Error('Snapshot output prefix belongs to another workspace');
      }

      const prefixBytes = utf8ByteLength(prefix.text);
      const fullPrefix = prefixBytes === prefix.offset && prefix.text.startsWith(existing.text);
      if (!fullPrefix && prefix.offset !== existing.offset + prefixBytes) {
        throw new Error('Snapshot output prefix did not match the requested byte range');
      }

      const nextText = fullPrefix ? prefix.text : existing.text + prefix.text;
      const updated: StreamBufferEntry = existing.isComplete
        ? {
            ...existing,
            text: nextText,
            offset: prefix.offset,
            status: prefix.status,
          }
        : {
            snapshotId: existing.snapshotId,
            workspaceId: existing.workspaceId,
            nodeId: existing.nodeId,
            text: nextText,
            offset: prefix.offset,
            status: prefix.status,
            isComplete: false,
            exitCode: null,
            streamPhase: 'streaming',
            errorMessage: null,
          };
      this.putEntry(updated);
      return updated;
    }

    if (frame.type === 'delta') {
      const delta = frame.payload;
      if (delta.snapshotId !== snapshotId) {
        return existing;
      }
      if (existing.isComplete) {
        return existing;
      }

      const chunk = delta.chunk;
      const chunkBytes = utf8ByteLength(chunk);
      if (delta.offset <= existing.offset) {
        return existing;
      }
      if (delta.offset !== existing.offset + chunkBytes) {
        throw new Error('Snapshot output delta skipped or overlapped bytes');
      }

      const updated: StreamBufferEntry = {
        snapshotId: existing.snapshotId,
        workspaceId: existing.workspaceId,
        nodeId: existing.nodeId,
        text: existing.text + chunk,
        offset: delta.offset,
        status: existing.status,
        isComplete: false,
        exitCode: null,
        streamPhase: 'streaming',
        errorMessage: null,
      };
      this.putEntry(updated);
      return updated;
    }

    const completed = frame.payload;
    if (completed.snapshotId !== snapshotId) {
      return existing;
    }
    if (completed.totalBytes !== existing.offset) {
      throw new Error('Snapshot output completed before all bytes were received');
    }
    const updated: StreamBufferEntry = {
      ...existing,
      status: completed.status,
      isComplete: true,
      exitCode: completed.exitCode,
      streamPhase: 'completed',
      errorMessage: null,
    };
    this.putEntry(updated);
    return updated;
  }

  public abortSnapshot(snapshotId: SnapshotId): void {
    const controller = this.activeControllers.get(snapshotId);
    if (controller !== undefined) {
      controller.abort();
      this.activeControllers.delete(snapshotId);
    }
    const existing = this.entries.get(snapshotId);
    if (existing !== undefined && !existing.isComplete && existing.streamPhase !== 'aborted') {
      this.putEntry({
        snapshotId: existing.snapshotId,
        workspaceId: existing.workspaceId,
        nodeId: existing.nodeId,
        text: existing.text,
        offset: existing.offset,
        status: existing.status,
        isComplete: false,
        exitCode: null,
        streamPhase: 'aborted',
        errorMessage: null,
      });
    }
  }

  public abortAll(): void {
    for (const snapshotId of [...this.activeControllers.keys()]) {
      this.abortSnapshot(snapshotId);
    }
  }

  public evictSnapshots(snapshotIds: Iterable<SnapshotId>): void {
    const removedIds = new Set<SnapshotId>();
    for (const snapshotId of snapshotIds) {
      const controller = this.activeControllers.get(snapshotId);
      if (controller !== undefined) {
        controller.abort();
        this.activeControllers.delete(snapshotId);
      }
      if (this.entries.has(snapshotId)) {
        removedIds.add(snapshotId);
      }
    }
    if (removedIds.size === 0) {
      return;
    }
    const nextEntries = new Map(this.entries);
    for (const id of removedIds) {
      nextEntries.delete(id);
    }
    this.entries = nextEntries;
    this.pruneNodeBindings(removedIds);
    this.emitSnapshot();
  }

  private async consumeOutputStream(
    client: SnapshotStreamClient,
    workspaceId: WorkspaceId,
    snapshotId: SnapshotId,
    filter: ExecutionSnapshotFilterParams,
    controller: AbortController,
  ): Promise<void> {
    try {
      for await (const frame of client.streamSnapshotOutput(
        workspaceId,
        snapshotId,
        filter,
        controller.signal,
      )) {
        if (controller.signal.aborted || this.activeControllers.get(snapshotId) !== controller) {
          return;
        }
        this.applyFrame(snapshotId, frame);
      }
      if (controller.signal.aborted || this.activeControllers.get(snapshotId) !== controller) {
        return;
      }
      const tail = this.entries.get(snapshotId);
      if (tail?.isComplete === false) {
        throw new Error('Snapshot output disconnected before completion');
      }
    } catch (error: unknown) {
      if (
        isAbortError(error, controller.signal) ||
        this.activeControllers.get(snapshotId) !== controller
      ) {
        return;
      }
      const existing = this.entries.get(snapshotId);
      if (existing !== undefined && !existing.isComplete) {
        const message = error instanceof Error ? error.message : 'Output stream failed';
        this.putEntry({
          snapshotId: existing.snapshotId,
          workspaceId: existing.workspaceId,
          nodeId: existing.nodeId,
          text: existing.text,
          offset: existing.offset,
          status: existing.status,
          isComplete: false,
          exitCode: null,
          streamPhase: 'error',
          errorMessage: message,
        });
      }
    } finally {
      if (this.activeControllers.get(snapshotId) === controller) {
        this.activeControllers.delete(snapshotId);
      }
    }
  }

  private putEntry(entry: StreamBufferEntry, nodeId?: NodeId): void {
    const nextEntries = new Map(this.entries);
    // Re-insert so Map iteration order tracks recency for bounded non-active eviction.
    nextEntries.delete(entry.snapshotId);
    nextEntries.set(entry.snapshotId, entry);
    const evictedIds = this.evictExcessInactiveEntries(nextEntries, entry.snapshotId);
    this.entries = nextEntries;

    if (evictedIds.size > 0) {
      this.pruneNodeBindings(evictedIds);
    }
    if (nodeId !== undefined && this.nodeBindings.get(nodeId) !== entry.snapshotId) {
      const nextBindings = new Map(this.nodeBindings);
      nextBindings.set(nodeId, entry.snapshotId);
      this.nodeBindings = nextBindings;
    }

    this.emitSnapshot();
  }

  private evictExcessInactiveEntries(
    entries: Map<SnapshotId, StreamBufferEntry>,
    protectedSnapshotId: SnapshotId,
  ): Set<SnapshotId> {
    const evicted = new Set<SnapshotId>();
    if (entries.size <= this.maxEntries) {
      return evicted;
    }
    for (const candidateId of entries.keys()) {
      if (entries.size <= this.maxEntries) {
        break;
      }
      if (candidateId === protectedSnapshotId || this.activeControllers.has(candidateId)) {
        continue;
      }
      entries.delete(candidateId);
      evicted.add(candidateId);
    }
    return evicted;
  }

  private pruneNodeBindings(removedIds: ReadonlySet<SnapshotId>): void {
    let nextBindings: Map<NodeId, SnapshotId> | null = null;
    for (const [boundNodeId, boundSnapshotId] of this.nodeBindings.entries()) {
      if (removedIds.has(boundSnapshotId)) {
        nextBindings ??= new Map(this.nodeBindings);
        nextBindings.delete(boundNodeId);
      }
    }
    if (nextBindings !== null) {
      this.nodeBindings = nextBindings;
    }
  }

  private emitSnapshot(): void {
    this.snapshot = {
      entries: this.entries,
      nodeBindings: this.nodeBindings,
      version: this.snapshot.version + 1,
    };
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const defaultExecutionStreamBufferStore = new StreamBufferStore();
