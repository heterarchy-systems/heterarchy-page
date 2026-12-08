import {
  WireDecodeError,
  expectRecord,
  expectString,
  requireField,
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
    workspaceId: parseWorkspaceId(
      requireField(rec, 'workspaceId', path),
      `${path}.workspaceId`,
    ),
    locationId: parseLocationId(requireField(rec, 'locationId', path), `${path}.locationId`),
    locationRevision: parseLocationRevision(
      requireField(rec, 'locationRevision', path),
      `${path}.locationRevision`,
    ),
    workspaceRevision: parseWorkspaceRevision(
      requireField(rec, 'workspaceRevision', path),
      `${path}.workspaceRevision`,
    ),
    locator: expectString(requireField(rec, 'locator', path), `${path}.locator`),
  };
}

export function decodeConsoleLaunchDagRunResponse(
  value: unknown,
  expectedWorkspaceId?: WorkspaceId,
): ConsoleLaunchDagRunResponse {
  const path = 'console.dagRun.launch';
  const rec = expectRecord(value, path);
  const base = decodeLaunchDagRunResponse(value, expectedWorkspaceId);
  const registeredScope = decodeWorkspaceQueryScope(
    requireField(rec, 'registeredScope', path),
    `${path}.registeredScope`,
  );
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
