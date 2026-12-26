import { enumOf, expectRecord, expectString, field, listOf } from '../../../shared/decode';
import { parseLocationId, parseLocationRevision, parseWorkspaceId, parseWorkspaceRevision } from '../../../shared/ids';
import { LOCATION_STATES } from './enumVocab';
import { decodeForgeEnvelope } from './envelopeHelpers';
import type { ForgeLocationEntry, ForgeWorkspaceEntry } from '../types';

export function decodeForgeLocationList(value: unknown): readonly ForgeLocationEntry[] {
  return decodeForgeEnvelope(value, 'forge.locations', (res, path) => {
    const rec = expectRecord(res, path);
    return field(rec, 'entries', path, listOf((item, itemPath) => {
      const entry = expectRecord(item, itemPath);
      return {
        location_id: field(entry, 'location_id', itemPath, parseLocationId),
        display_name: field(entry, 'display_name', itemPath, expectString),
        revision: field(entry, 'revision', itemPath, parseLocationRevision),
        state: field(entry, 'state', itemPath, enumOf(LOCATION_STATES)),
      };
    }));
  });
}

export function decodeForgeWorkspaceList(value: unknown): readonly ForgeWorkspaceEntry[] {
  return decodeForgeEnvelope(value, 'forge.workspaces', (res, path) => {
    const rec = expectRecord(res, path);
    return field(rec, 'entries', path, listOf((item, itemPath) => {
      const entry = expectRecord(item, itemPath);
      return {
        locator: field(entry, 'locator', itemPath, expectString),
        display_name: field(entry, 'display_name', itemPath, expectString),
        workspace_id: field(entry, 'workspace_id', itemPath, parseWorkspaceId),
        workspace_revision: field(entry, 'workspace_revision', itemPath, parseWorkspaceRevision),
      };
    }));
  });
}
