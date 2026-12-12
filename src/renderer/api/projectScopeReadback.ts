import { expectArray, expectBoolean, expectEnum, expectInteger, expectNullable, expectRecord, expectString, WireDecodeError } from '../../shared/decode';
import type { ConsoleProjectItem } from './types';

export interface ScopeReadback {
  readonly status: 'IN_FLIGHT' | 'CONFIRMED' | 'UNCERTAIN';
  readonly updatedAtMs: number;
  readonly forgeError: boolean;
}

/** Last recorded provisioning attempt, not a live grant to execute or write. */
export function decodeScopeReadback(value: unknown, project: ConsoleProjectItem): ScopeReadback | null {
  const rec = expectRecord(value, 'scopeIntents');
  const items = expectArray(rec.items, 'scopeIntents.items');
  if (items.length > 1 || expectInteger(rec.corrupted_count, 'scopeIntents.corrupted_count', { min: 0 }) !== 0) {
    throw new WireDecodeError('scopeIntents', 'invalid scope history');
  }
  if (items.length === 0) return null;
  const item = expectRecord(items[0], 'scopeIntent');
  if (item.project_id !== project.projectId || !expectBoolean(item.project_exists, 'project_exists')) {
    throw new WireDecodeError('scopeIntent.project_id', 'unexpected project');
  }
  const workspaceId = expectNullable(item.workspace_id, 'workspace_id', expectString);
  const updatedAtMs = expectInteger(item.updated_at_ms, 'updated_at_ms', { min: 0, max: 8640000000000000 });
  if (updatedAtMs < project.createdAtMs || expectBoolean(item.delete_requested, 'delete_requested')) return null;
  const status = expectEnum(item.status, 'scopeIntent.status', ['IN_FLIGHT', 'CONFIRMED', 'UNCERTAIN'] as const);
  if (workspaceId !== project.workspaceId && (workspaceId !== null || status === 'CONFIRMED')) {
    throw new WireDecodeError('scopeIntent.workspace_id', 'unexpected workspace');
  }
  const reason = expectNullable(item.uncertain_reason, 'uncertain_reason', expectString);
  return { status, updatedAtMs, forgeError: reason?.startsWith('forge_') === true };
}
