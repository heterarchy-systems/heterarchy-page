import {
  expectRecord,
  expectString,
  field,
  WireDecodeError,
} from '../../shared/decode';
import {
  parseLocationId,
  parseLocationRevision,
  parseWorkspaceId,
  parseWorkspaceRevision,
  type WorkspaceId,
} from '../../shared/ids';
import { decodeLaunchDagRunResponse } from './decoders';
import type { ConsoleLaunchDagRunResponse, WorkspaceQueryScope } from './types';

function decodeWorkspaceQueryScope(value: unknown, path: string): WorkspaceQueryScope {
  const rec = expectRecord(value, path);
  return {
    workspaceId: field(rec, 'workspaceId', path, parseWorkspaceId),
    locationId: field(rec, 'locationId', path, parseLocationId),
    locationRevision: field(rec, 'locationRevision', path, parseLocationRevision),
    workspaceRevision: field(rec, 'workspaceRevision', path, parseWorkspaceRevision),
    locator: field(rec, 'locator', path, expectString),
  };
}

export function decodeConsoleLaunchDagRunResponse(
  value: unknown,
  expectedWorkspaceId?: WorkspaceId,
): ConsoleLaunchDagRunResponse {
  const path = 'console.dagRun.launch';
  const rec = expectRecord(value, path);
  const base = decodeLaunchDagRunResponse(value, expectedWorkspaceId);
  const registeredScope = field(rec, 'registeredScope', path, decodeWorkspaceQueryScope);
  if (expectedWorkspaceId !== undefined && registeredScope.workspaceId !== expectedWorkspaceId) {
    throw new WireDecodeError(
      `${path}.registeredScope.workspaceId`,
      `expected correlation ${expectedWorkspaceId}, got ${registeredScope.workspaceId}`,
    );
  }
  if (registeredScope.workspaceId !== base.run.workspaceId) {
    throw new WireDecodeError(
      `${path}.registeredScope.workspaceId`,
      `expected correlation ${base.run.workspaceId}, got ${registeredScope.workspaceId}`,
    );
  }
  return {
    ...base,
    registeredScope,
  };
}
