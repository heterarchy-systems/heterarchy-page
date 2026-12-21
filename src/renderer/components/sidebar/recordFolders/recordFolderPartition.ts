import type { RecordFoldersController } from './useRecordFolders';

/** Group visible record IDs by their user folder; unfiled records are returned separately. */
export function partitionRecordsByFolder<T>(
  items: readonly T[],
  idOf: (item: T) => string,
  controller: RecordFoldersController,
): { readonly byFolder: ReadonlyMap<string, readonly string[]>; readonly unfiled: readonly T[] } {
  const folderIds = new Set(controller.snapshot.folders.map((folder) => folder.folderId));
  const byFolder = new Map<string, string[]>();
  const unfiled: T[] = [];
  for (const item of items) {
    const id = idOf(item);
    if (controller.snapshot.deletedIds.has(id)) continue;
    const folderId = controller.snapshot.assignments.get(id);
    if (folderId !== undefined && folderIds.has(folderId)) {
      const list = byFolder.get(folderId);
      if (list !== undefined) list.push(id);
      else byFolder.set(folderId, [id]);
    } else {
      unfiled.push(item);
    }
  }
  return { byFolder, unfiled };
}
