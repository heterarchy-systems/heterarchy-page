import { useEffect, useSyncExternalStore } from 'react';
import type { SnapshotId, WorkspaceId } from '../../../shared/ids';
import type { ExecutionSnapshotFilterParams } from '../../api/types';
import {
  defaultExecutionStreamBufferStore,
  type SnapshotStreamClient,
  type StreamBufferEntry,
  type StreamBufferStore,
} from '../../stores/streamBufferStore';

export interface UseSnapshotConsoleStreamParams {
  readonly client?: SnapshotStreamClient | undefined;
  readonly workspaceId: WorkspaceId | null;
  readonly snapshotId: SnapshotId | null;
  readonly filter: Omit<ExecutionSnapshotFilterParams, 'fromOffset'> | null;
  readonly enabled?: boolean | undefined;
  readonly fallbackText?: string | null | undefined;
  readonly store?: StreamBufferStore | undefined;
}

export interface SnapshotConsoleStreamView {
  readonly streamKey: string;
  readonly text: string;
  readonly offset: number;
  readonly isCompleted: boolean;
  readonly isStreaming: boolean;
  readonly statusLabel: string;
  readonly errorMessage: string | null;
  readonly hasBuffer: boolean;
}

function resolveStatusLabel(entry: StreamBufferEntry | undefined, hasFallback: boolean): string {
  if (entry === undefined) {
    return hasFallback ? '저장된 출력' : '출력 대기 중';
  }
  switch (entry.streamPhase) {
    case 'catching_up':
      return '스트림 동기화 중…';
    case 'streaming':
      return '실시간 실행 스트림';
    case 'completed':
      return entry.exitCode !== null
        ? `실행 완료 (exit ${String(entry.exitCode)})`
        : `실행 종료 (${entry.status})`;
    case 'aborted':
      return '스트림 일시 중단됨';
    case 'error':
      return '스트림 오류';
  }
}

function resolveConsoleStreamView(
  entry: StreamBufferEntry | undefined,
  snapshotId: SnapshotId | null,
  fallbackText: string | null,
): SnapshotConsoleStreamView {
  const hasFallback = fallbackText !== null && fallbackText.length > 0;
  const effectiveText =
    entry !== undefined && entry.text.length > 0 ? entry.text : (fallbackText ?? '');
  const isCompleted = entry !== undefined ? entry.isComplete : hasFallback;
  const isStreaming =
    entry !== undefined &&
    (entry.streamPhase === 'catching_up' || entry.streamPhase === 'streaming');
  return {
    streamKey: snapshotId ?? 'empty-snapshot',
    text: effectiveText,
    offset: entry?.offset ?? effectiveText.length,
    isCompleted,
    isStreaming,
    statusLabel: resolveStatusLabel(entry, hasFallback),
    errorMessage: entry?.errorMessage ?? null,
    hasBuffer: entry !== undefined || hasFallback,
  };
}

function canOpenSnapshotStream(params: {
  readonly enabled: boolean;
  readonly client: SnapshotStreamClient | undefined;
  readonly workspaceId: WorkspaceId | null;
  readonly snapshotId: SnapshotId | null;
  readonly filter: Omit<ExecutionSnapshotFilterParams, 'fromOffset'> | null;
}): boolean {
  return (
    params.enabled &&
    params.client !== undefined &&
    params.workspaceId !== null &&
    params.snapshotId !== null &&
    params.filter !== null
  );
}

/**
 * Subscribes cleanly to `StreamBufferStore` (`ensureStream`) for a live or completed agent snapshot.
 * Never aborts-and-repolls every 280ms; preserves caught-up `0..offset` buffers across selections.
 */
export function useSnapshotConsoleStream({
  client,
  workspaceId,
  snapshotId,
  filter,
  enabled = true,
  fallbackText = null,
  store = defaultExecutionStreamBufferStore,
}: UseSnapshotConsoleStreamParams): SnapshotConsoleStreamView {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  useEffect(() => {
    if (
      !canOpenSnapshotStream({ enabled, client, workspaceId, snapshotId, filter }) ||
      client === undefined ||
      workspaceId === null ||
      snapshotId === null ||
      filter === null
    ) {
      return undefined;
    }
    return store.ensureStream({ client, workspaceId, snapshotId, filter });
  }, [store, client, workspaceId, snapshotId, filter, enabled]);

  const entry = snapshotId !== null ? snapshot.entries.get(snapshotId) : undefined;
  return resolveConsoleStreamView(entry, snapshotId, fallbackText);
}
