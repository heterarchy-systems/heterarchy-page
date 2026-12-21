import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createRecordFolder,
  deleteRecordFolder,
  deleteRecords,
  EMPTY_RECORD_FOLDER_SNAPSHOT,
  fetchRecordFolders,
  moveRecordsToFolder,
  renameRecordFolder,
  stopRecord,
  type RecordFolderSnapshot,
  type RecordKind,
} from './recordFolderClient';

const POLL_INTERVAL_MS = 15_000;

export interface RecordFoldersController {
  readonly kind: RecordKind;
  readonly snapshot: RecordFolderSnapshot;
  readonly error: string | null;
  readonly createFolder: (name: string) => Promise<void>;
  readonly renameFolder: (folderId: string, name: string) => Promise<void>;
  readonly deleteFolder: (folderId: string, deleteItems: boolean) => Promise<void>;
  readonly moveItems: (itemIds: readonly string[], folderId: string | null) => Promise<void>;
  readonly deleteItems: (itemIds: readonly string[]) => Promise<void>;
  readonly stopItem: (itemId: string) => Promise<void>;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function withAssignments(
  snapshot: RecordFolderSnapshot,
  itemIds: readonly string[],
  folderId: string | null,
): RecordFolderSnapshot {
  const assignments = new Map(snapshot.assignments);
  for (const id of itemIds) {
    if (folderId === null) assignments.delete(id);
    else assignments.set(id, folderId);
  }
  return { ...snapshot, assignments };
}

function withDeleted(snapshot: RecordFolderSnapshot, itemIds: readonly string[]): RecordFolderSnapshot {
  const deletedIds = new Set(snapshot.deletedIds);
  const assignments = new Map(snapshot.assignments);
  for (const id of itemIds) {
    deletedIds.add(id);
    assignments.delete(id);
  }
  return { ...snapshot, deletedIds, assignments };
}

/**
 * Owner of one record kind's folders for the selected workspace. Mutations apply optimistically and
 * reconcile with the gateway; a light poll picks up changes agents make through MCP.
 */
export function useRecordFolders(params: {
  readonly kind: RecordKind;
  readonly workspaceId: string | null;
  readonly gatewayUrl?: string | undefined;
  readonly enabled: boolean;
}): RecordFoldersController {
  const { kind, workspaceId, gatewayUrl, enabled } = params;
  const scope = `${kind}:${workspaceId ?? ''}`;
  const [state, setState] = useState<{ readonly scope: string; readonly snapshot: RecordFolderSnapshot }>({
    scope,
    snapshot: EMPTY_RECORD_FOLDER_SNAPSHOT,
  });
  const [error, setError] = useState<string | null>(null);
  const scopeRef = useRef(scope);
  const snapshot = state.scope === scope ? state.snapshot : EMPTY_RECORD_FOLDER_SNAPSHOT;
  const options = { gatewayUrl };

  const refresh = useCallback(async (): Promise<void> => {
    const requested = `${kind}:${workspaceId ?? ''}`;
    try {
      const next = await fetchRecordFolders(kind, workspaceId, { gatewayUrl });
      if (scopeRef.current === requested) {
        setState({ scope: requested, snapshot: next });
        setError(null);
      }
    } catch {
      // Background refresh keeps the last snapshot and retries on the next poll; only user actions
      // surface an alert, so a transient gateway outage never hijacks the sidebar's alert region.
    }
  }, [kind, workspaceId, gatewayUrl]);

  useEffect(() => {
    scopeRef.current = scope;
    if (!enabled) return undefined;
    const initial = setTimeout(() => void refresh(), 0);
    const timer = setInterval(() => void refresh(), POLL_INTERVAL_MS);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, [enabled, refresh, scope]);

  const patch = (update: (prev: RecordFolderSnapshot) => RecordFolderSnapshot): void => {
    setState((prev) => ({ scope, snapshot: update(prev.scope === scope ? prev.snapshot : EMPTY_RECORD_FOLDER_SNAPSHOT) }));
  };

  const run = async (operation: () => Promise<void>): Promise<void> => {
    try {
      await operation();
      setError(null);
    } catch (cause: unknown) {
      setError(describeError(cause));
    }
    await refresh();
  };

  return {
    kind,
    snapshot,
    error,
    createFolder: (name) => run(async () => { await createRecordFolder(kind, name, workspaceId, options); }),
    renameFolder: (folderId, name) => run(() => renameRecordFolder(folderId, name, options)),
    deleteFolder: (folderId, deleteItemsToo) =>
      run(() => deleteRecordFolder(folderId, deleteItemsToo, options)),
    moveItems: (itemIds, folderId) => {
      patch((prev) => withAssignments(prev, itemIds, folderId));
      return run(async () => {
        await moveRecordsToFolder(kind, itemIds, folderId, workspaceId, options);
      });
    },
    deleteItems: (itemIds) => {
      patch((prev) => withDeleted(prev, itemIds));
      return run(() => deleteRecords(kind, itemIds, workspaceId, options));
    },
    stopItem: (itemId) => run(() => stopRecord(kind, itemId, workspaceId, options)),
  };
}
