import { useEffect, useSyncExternalStore } from 'react';
import type { SnapshotId, WorkspaceId } from '../../../shared/ids';
import type { ExecutionSnapshotFilterParams } from '../../api/types';
import {
  defaultExecutionStreamBufferStore,
  type SnapshotStreamClient,
  type StreamBufferEntry,
} from '../../stores/streamBufferStore';

export interface UseSnapshotConsoleStreamParams {
  readonly client?: SnapshotStreamClient | undefined;
  readonly workspaceId: WorkspaceId | null;
  readonly snapshotId: SnapshotId | null;
  readonly filter: Omit<ExecutionSnapshotFilterParams, 'fromOffset'> | null;
  readonly enabled?: boolean | undefined;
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

function resolveStatusLabel(entry: StreamBufferEntry | undefined): string {
  if (entry === undefined) {
    return '출력 대기 중';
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
): SnapshotConsoleStreamView {
  const effectiveText = entry?.text ?? '';
  const isCompleted = entry !== undefined ? entry.isComplete : false;
  const isStreaming =
    entry !== undefined &&
    (entry.streamPhase === 'catching_up' || entry.streamPhase === 'streaming');
  return {
    streamKey: snapshotId ?? 'empty-snapshot',
    text: effectiveText,
    offset: entry?.offset ?? effectiveText.length,
    isCompleted,
    isStreaming,
    statusLabel: resolveStatusLabel(entry),
    errorMessage: entry?.errorMessage ?? null,
    hasBuffer: entry !== undefined,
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
}: UseSnapshotConsoleStreamParams): SnapshotConsoleStreamView {
  // Select one entry, so another snapshot's stream does not re-render this console.
  const entry = useSyncExternalStore(defaultExecutionStreamBufferStore.subscribe, () =>
    snapshotId !== null
      ? defaultExecutionStreamBufferStore.getSnapshot().entries.get(snapshotId)
      : undefined,
  );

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
    return defaultExecutionStreamBufferStore.ensureStream({ client, workspaceId, snapshotId, filter });
  }, [client, workspaceId, snapshotId, filter, enabled]);

  return resolveConsoleStreamView(entry, snapshotId);
}
