import {
  decodeArray,
  expectEnum,
  expectNullable,
  expectNumber,
  expectRecord,
  expectString,
  requireField,
} from '../../../../shared/decode';
import { requestConsoleJson, type ConsoleRequestOptions } from '../../../api/consoleJsonRequest';

export type RecordKind = 'dag' | 'discussion';

const RECORD_KINDS: readonly RecordKind[] = ['dag', 'discussion'];

export interface RecordFolder {
  readonly folderId: string;
  readonly itemKind: RecordKind;
  readonly workspaceId: string | null;
  readonly name: string;
  readonly itemCount: number;
}

export interface RecordFolderSnapshot {
  readonly folders: readonly RecordFolder[];
  /** Record ID -> folder ID for records filed into a user folder. */
  readonly assignments: ReadonlyMap<string, string>;
  /** Records a person or agent deleted; lists must hide them. */
  readonly deletedIds: ReadonlySet<string>;
}

export const EMPTY_RECORD_FOLDER_SNAPSHOT: RecordFolderSnapshot = {
  folders: [],
  assignments: new Map(),
  deletedIds: new Set(),
};

function decodeFolder(value: unknown, path: string): RecordFolder {
  const rec = expectRecord(value, path);
  return {
    folderId: expectString(requireField(rec, 'folder_id', path), `${path}.folder_id`),
    itemKind: expectEnum(requireField(rec, 'item_kind', path), `${path}.item_kind`, RECORD_KINDS),
    workspaceId: expectNullable(requireField(rec, 'workspace_id', path), `${path}.workspace_id`, expectString),
    name: expectString(requireField(rec, 'name', path), `${path}.name`),
    itemCount: expectNumber(requireField(rec, 'item_count', path), `${path}.item_count`),
  };
}

function decodeAssignment(value: unknown, path: string): readonly [string, string] {
  const rec = expectRecord(value, path);
  return [
    expectString(requireField(rec, 'item_id', path), `${path}.item_id`),
    expectString(requireField(rec, 'folder_id', path), `${path}.folder_id`),
  ];
}

export function decodeRecordFolderSnapshot(value: unknown, path = 'console.itemFolders'): RecordFolderSnapshot {
  const rec = expectRecord(value, path);
  return {
    folders: decodeArray(requireField(rec, 'folders', path), `${path}.folders`, decodeFolder),
    assignments: new Map(
      decodeArray(requireField(rec, 'assignments', path), `${path}.assignments`, decodeAssignment),
    ),
    deletedIds: new Set(
      decodeArray(requireField(rec, 'deleted_item_ids', path), `${path}.deleted_item_ids`, expectString),
    ),
  };
}

const FOLDERS_PATH = '/diagnostics/console/item-folders';

export async function fetchRecordFolders(
  kind: RecordKind,
  workspaceId: string | null,
  options: ConsoleRequestOptions = {},
): Promise<RecordFolderSnapshot> {
  const query = new URLSearchParams({ item_kind: kind });
  if (workspaceId !== null) query.set('workspace_id', workspaceId);
  return decodeRecordFolderSnapshot(
    await requestConsoleJson('GET', `${FOLDERS_PATH}?${query.toString()}`, undefined, options),
  );
}

export async function createRecordFolder(
  kind: RecordKind,
  name: string,
  workspaceId: string | null,
  options: ConsoleRequestOptions = {},
): Promise<RecordFolder> {
  const body = { item_kind: kind, name, workspace_id: workspaceId };
  return decodeFolder(await requestConsoleJson('POST', FOLDERS_PATH, body, options), 'console.itemFolder');
}

export async function renameRecordFolder(
  folderId: string,
  name: string,
  options: ConsoleRequestOptions = {},
): Promise<void> {
  await requestConsoleJson('PATCH', `${FOLDERS_PATH}/${encodeURIComponent(folderId)}`, { name }, options);
}

export async function deleteRecordFolder(
  folderId: string,
  deleteItems: boolean,
  options: ConsoleRequestOptions = {},
): Promise<void> {
  const path = `${FOLDERS_PATH}/${encodeURIComponent(folderId)}/delete`;
  await requestConsoleJson('POST', path, { delete_items: deleteItems }, options);
}

export async function moveRecordsToFolder(
  kind: RecordKind,
  itemIds: readonly string[],
  folderId: string | null,
  workspaceId: string | null,
  options: ConsoleRequestOptions = {},
): Promise<RecordFolderSnapshot> {
  const body = { item_kind: kind, item_ids: [...itemIds], folder_id: folderId, workspace_id: workspaceId };
  return decodeRecordFolderSnapshot(await requestConsoleJson('POST', `${FOLDERS_PATH}/move`, body, options));
}

export async function deleteRecords(
  kind: RecordKind,
  itemIds: readonly string[],
  workspaceId: string | null,
  options: ConsoleRequestOptions = {},
): Promise<void> {
  if (kind === 'dag') {
    if (workspaceId === null) throw new Error('A workspace is required to delete DAG run records.');
    const body = { workspace_id: workspaceId, dag_run_ids: [...itemIds] };
    await requestConsoleJson('POST', '/diagnostics/console/dag-run-records/delete', body, options);
    return;
  }
  const body = { session_ids: [...itemIds], workspace_id: workspaceId };
  await requestConsoleJson('POST', '/diagnostics/console/discussion-records/delete', body, options);
}

export async function stopRecord(
  kind: RecordKind,
  itemId: string,
  workspaceId: string | null,
  options: ConsoleRequestOptions = {},
): Promise<void> {
  if (kind === 'dag') {
    if (workspaceId === null) throw new Error('A workspace is required to stop a DAG run.');
    const body = { workspace_id: workspaceId, dag_run_id: itemId };
    await requestConsoleJson('POST', '/diagnostics/console/dag-run-records/stop', body, options);
    return;
  }
  const path = `/diagnostics/console/discussions/${encodeURIComponent(itemId)}/stop`;
  await requestConsoleJson('POST', path, undefined, options);
}
