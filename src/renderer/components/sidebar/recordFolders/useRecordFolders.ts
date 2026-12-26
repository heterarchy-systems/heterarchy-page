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
import { describeError } from '../../../api/gatewayErrors';

const POLL_INTERVAL_MS = 15_000;

export interface RecordFoldersController {
  readonly kind: RecordKind;
  readonly snapshot: RecordFolderSnapshot;
  /** IDs confirmed hard-deleted during this view session before parent list reconciliation completes. */
  readonly removedIds: ReadonlySet<string>;
  readonly error: string | null;
  readonly refresh: () => Promise<void>;
  readonly createFolder: (name: string) => Promise<void>;
  readonly renameFolder: (folderId: string, name: string) => Promise<void>;
  readonly deleteFolder: (folderId: string, deleteItems: boolean) => Promise<void>;
  readonly moveItems: (itemIds: readonly string[], folderId: string | null) => Promise<void>;
  readonly deleteItems: (itemIds: readonly string[]) => Promise<void>;
  readonly stopItem: (itemId: string) => Promise<void>;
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

function withoutAssignments(
  snapshot: RecordFolderSnapshot,
  itemIds: readonly string[],
): RecordFolderSnapshot {
  const assignments = new Map(snapshot.assignments);
  for (const id of itemIds) assignments.delete(id);
  return { ...snapshot, assignments };
}

const EMPTY_REMOVED_IDS: ReadonlySet<string> = new Set();

/**
 * Owner of one record kind's folders for the selected workspace. Mutations apply optimistically and
 * reconcile with the gateway; a light poll picks up changes agents make through MCP.
 */
export function useRecordFolders(params: {
  readonly kind: RecordKind;
  readonly workspaceId: string | null;
  readonly gatewayUrl?: string | undefined;
  readonly enabled: boolean;
  readonly onItemsRemoved?: ((itemIds: readonly string[]) => void) | undefined;
}): RecordFoldersController {
  const { kind, workspaceId, gatewayUrl, enabled, onItemsRemoved } = params;
  const scope = `${kind}:${workspaceId ?? ''}`;
  const [state, setState] = useState<{ readonly scope: string; readonly snapshot: RecordFolderSnapshot }>({
    scope,
    snapshot: EMPTY_RECORD_FOLDER_SNAPSHOT,
  });
  const [removedState, setRemovedState] = useState<{
    readonly scope: string;
    readonly ids: ReadonlySet<string>;
  }>({ scope, ids: EMPTY_REMOVED_IDS });
  const [error, setError] = useState<string | null>(null);
  const scopeRef = useRef(scope);
  const latestReadRef = useRef(0);
  const snapshot = state.scope === scope ? state.snapshot : EMPTY_RECORD_FOLDER_SNAPSHOT;
  const removedIds = removedState.scope === scope ? removedState.ids : EMPTY_REMOVED_IDS;
  const options = { gatewayUrl };

  const refresh = useCallback(async (): Promise<void> => {
    const requested = `${kind}:${workspaceId ?? ''}`;
    const readId = ++latestReadRef.current;
    try {
      const next = await fetchRecordFolders(kind, workspaceId, { gatewayUrl });
      // A poll that began before a folder change must not undo it.
      if (scopeRef.current === requested && readId === latestReadRef.current) {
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

  const markRemoved = (itemIds: readonly string[]): void => {
    if (itemIds.length === 0) return;
    setRemovedState((prev) => {
      const next = new Set(prev.scope === scope ? prev.ids : []);
      for (const id of itemIds) next.add(id);
      return { scope, ids: next };
    });
    patch((prev) => withoutAssignments(prev, itemIds));
    onItemsRemoved?.(itemIds);
  };

  return {
    kind,
    snapshot,
    removedIds,
    error,
    refresh,
    createFolder: (name) => run(async () => { await createRecordFolder(kind, name, workspaceId, options); }),
    renameFolder: (folderId, name) => run(() => renameRecordFolder(folderId, name, options)),
    deleteFolder: (folderId, deleteItemsToo) =>
      run(async () => {
        const filedInFolder = deleteItemsToo
          ? Array.from(snapshot.assignments.entries())
              .filter(([, assignedFolderId]) => assignedFolderId === folderId)
              .map(([itemId]) => itemId)
          : [];
        const result = await deleteRecordFolder(folderId, deleteItemsToo, options);
        if (deleteItemsToo) {
          const merged = Array.from(new Set([...result.removedItemIds, ...filedInFolder]));
          markRemoved(merged);
        }
      }),
    moveItems: (itemIds, folderId) => {
      patch((prev) => withAssignments(prev, itemIds, folderId));
      return run(async () => {
        await moveRecordsToFolder(kind, itemIds, folderId, workspaceId, options);
      });
    },
    deleteItems: (itemIds) =>
      run(async () => {
        await deleteRecords(kind, itemIds, workspaceId, options);
        markRemoved(itemIds);
      }),
    stopItem: (itemId) => run(() => stopRecord(kind, itemId, workspaceId, options)),
  };
}
