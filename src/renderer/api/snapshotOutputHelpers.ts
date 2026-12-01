import { isPlainRecord } from '../../shared/decode';
import {
  parseNodeId,
  parseSnapshotId,
  parseSwarmRunId,
  parseWorkspaceId,
  type NodeId,
  type SnapshotId,
  type SwarmRunId,
  type WorkspaceId,
} from '../../shared/ids';
import type { ExecutionSnapshotFilterParams } from './types';

export function tryParseWorkspaceId(raw: string | null | undefined): WorkspaceId | null {
  if (raw === undefined || raw === null || raw.trim().length === 0) {
    return null;
  }
  try {
    return parseWorkspaceId(raw);
  } catch {
    return null;
  }
}

export function tryParseSwarmRunId(raw: string | null | undefined): SwarmRunId | null {
  if (raw === undefined || raw === null || raw.trim().length === 0) {
    return null;
  }
  try {
    return parseSwarmRunId(raw);
  } catch {
    return null;
  }
}

export function tryParseSnapshotId(raw: string | null | undefined): SnapshotId | null {
  if (raw === undefined || raw === null || raw.trim().length === 0) {
    return null;
  }
  try {
    return parseSnapshotId(raw);
  } catch {
    return null;
  }
}

export function tryParseNodeId(raw: string | null | undefined): NodeId | null {
  if (raw === undefined || raw === null || raw.trim().length === 0) {
    return null;
  }
  try {
    return parseNodeId(raw);
  } catch {
    return null;
  }
}

export type PurgeExecutionSnapshotsRequest =
  | { readonly snapshotIds: readonly SnapshotId[] }
  | { readonly swarmRunId: SwarmRunId }
  | { readonly snapshotIds: readonly SnapshotId[]; readonly swarmRunId: SwarmRunId };

export interface PurgeExecutionSnapshotsResponse {
  readonly purgedCount: number;
}

export interface SnapshotOutputStreamReader {
  streamSnapshotOutput(
    workspaceId: WorkspaceId,
    snapshotId: SnapshotId,
    filter: ExecutionSnapshotFilterParams,
    signal?: AbortSignal,
  ): AsyncGenerator<
    | {
        readonly type: 'snapshot_prefix';
        readonly payload: { readonly text: string };
      }
    | {
        readonly type: 'delta';
        readonly payload: { readonly chunk: string };
      }
    | {
        readonly type: 'completed';
        readonly payload: { readonly exitCode: number | null };
      }
  >;
}

export interface SnapshotPurgeClient {
  purgeExecutionSnapshots?:
    | ((
        workspaceId: WorkspaceId,
        request: PurgeExecutionSnapshotsRequest,
        signal?: AbortSignal,
      ) => Promise<PurgeExecutionSnapshotsResponse>)
    | undefined;
}

export function decodePurgeExecutionSnapshotsResponse(
  raw: unknown,
): PurgeExecutionSnapshotsResponse {
  if (!isPlainRecord(raw)) {
    throw new Error('Expected purgeExecutionSnapshots response object');
  }
  const purgedCount = raw.purgedCount;
  if (typeof purgedCount !== 'number' || !Number.isInteger(purgedCount) || purgedCount < 0) {
    throw new Error('Expected non-negative integer purgedCount in purge response');
  }
  return { purgedCount };
}

/**
 * Reads a persisted execution snapshot's complete UTF-8 stream output from offset `0`
 * (used on post-restart stage retries to recover full verbatim upstream stage context).
 */
export async function readPersistedSnapshotOutputText(params: {
  readonly client: SnapshotOutputStreamReader;
  readonly workspaceId: WorkspaceId;
  readonly snapshotId: SnapshotId;
  readonly filter: Omit<ExecutionSnapshotFilterParams, 'fromOffset'>;
  readonly timeoutMs?: number | undefined;
}): Promise<{ readonly text: string; readonly completed: boolean; readonly exitCode: number | null } | null> {
  if (typeof params.client.streamSnapshotOutput !== 'function') {
    return null;
  }
  const controller = new AbortController();
  const timeoutMs = params.timeoutMs ?? 8_000;
  const timer = globalThis.setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  let text = '';
  let completed = false;
  let exitCode: number | null = null;
  try {
    for await (const frame of params.client.streamSnapshotOutput(
      params.workspaceId,
      params.snapshotId,
      { ...params.filter, fromOffset: 0 },
      controller.signal,
    )) {
      if (frame.type === 'snapshot_prefix') {
        text = frame.payload.text;
      } else if (frame.type === 'delta') {
        text += frame.payload.chunk;
      } else {
        completed = true;
        exitCode = frame.payload.exitCode;
        break;
      }
    }
    return text.length > 0 ? { text, completed, exitCode } : null;
  } catch {
    return text.length > 0 ? { text, completed, exitCode } : null;
  } finally {
    globalThis.clearTimeout(timer);
    controller.abort();
  }
}

const NIL_UUID = '00000000-0000-0000-0000-000000000000';

export function purgeSwarmRunSnapshotsFireAndForget(params: {
  readonly client: SnapshotPurgeClient;
  readonly workspaceId: string | null | undefined;
  readonly swarmRunId: string | null | undefined;
}): void {
  if (typeof params.client.purgeExecutionSnapshots !== 'function') {
    return;
  }
  const workspaceId = tryParseWorkspaceId(params.workspaceId);
  const swarmRunId = tryParseSwarmRunId(params.swarmRunId);
  if (workspaceId === null || swarmRunId === null || swarmRunId === NIL_UUID) {
    return;
  }
  void params.client
    .purgeExecutionSnapshots(workspaceId, { swarmRunId })
    .catch(() => undefined);
}

export function purgeSnapshotIdsFireAndForget(params: {
  readonly client: SnapshotPurgeClient;
  readonly workspaceId: string | null | undefined;
  readonly rawSnapshotIds: readonly (string | null | undefined)[];
}): void {
  if (typeof params.client.purgeExecutionSnapshots !== 'function') {
    return;
  }
  const workspaceId = tryParseWorkspaceId(params.workspaceId);
  if (workspaceId === null) {
    return;
  }
  const uniqueIds: SnapshotId[] = [];
  const seen = new Set<string>();
  for (const raw of params.rawSnapshotIds) {
    const parsed = tryParseSnapshotId(raw);
    if (parsed !== null && parsed !== NIL_UUID && !seen.has(parsed)) {
      seen.add(parsed);
      uniqueIds.push(parsed);
      if (uniqueIds.length >= 256) {
        break;
      }
    }
  }
  if (uniqueIds.length === 0) {
    return;
  }
  void params.client
    .purgeExecutionSnapshots(workspaceId, { snapshotIds: uniqueIds })
    .catch(() => undefined);
}
