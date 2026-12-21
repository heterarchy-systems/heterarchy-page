import type { DragEvent } from 'react';
import type { RecordKind } from './recordFolderClient';

const RECORD_DRAG_MIME = 'application/x-heterarchy-record';

/** Start dragging one DAG run or Discussion record. */
export function writeRecordDrag(event: DragEvent, kind: RecordKind, itemId: string): void {
  event.dataTransfer.setData(RECORD_DRAG_MIME, `${kind}:${itemId}`);
  event.dataTransfer.setData('text/plain', itemId);
  event.dataTransfer.effectAllowed = 'move';
}

/** Whether a drag in progress carries a record (data itself is only readable on drop). */
export function hasRecordDrag(event: DragEvent): boolean {
  return Array.from(event.dataTransfer.types).includes(RECORD_DRAG_MIME);
}

/** The dropped record ID when it is of the expected kind, else null. */
export function readRecordDrag(event: DragEvent, kind: RecordKind): string | null {
  const raw = event.dataTransfer.getData(RECORD_DRAG_MIME);
  const prefix = `${kind}:`;
  return raw.startsWith(prefix) && raw.length > prefix.length ? raw.slice(prefix.length) : null;
}
