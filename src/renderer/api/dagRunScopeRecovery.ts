import {
  parseLocationId,
  parseLocationRevision,
  parseScopeRevision,
  parseWorkspaceId,
  parseWorkspaceRevision,
  type LocationId,
  type LocationRevision,
  type WorkspaceId,
} from '../../shared/ids';
import type { GatewayClient } from './gatewayClient';
import { GatewayHttpError } from './gatewayErrors';
import type {
  ConsoleLaunchRegisteredScopeInput,
  ForgeLocationEntry,
  ForgeWorkspaceEntry,
  ForgeWorkspaceScope,
  RegisteredWorkspaceScope,
} from './types';

export type ForgeLocationWorkspaceClient = Pick<
  GatewayClient,
  'listForgeWorkspaces' | 'listForgeWorkspaceScopeSnapshot'
>;

export async function fetchLocationWorkspacesWithFallback(
  client: ForgeLocationWorkspaceClient,
  locationId: LocationId,
  expectedRevision: LocationRevision,
  signal?: AbortSignal,
): Promise<readonly ForgeWorkspaceEntry[]> {
  try {
    return await client.listForgeWorkspaceScopeSnapshot(locationId, expectedRevision, signal);
  } catch (error: unknown) {
    if (
      !(error instanceof GatewayHttpError) ||
      (error.status !== 404 && error.status !== 405)
    ) {
      throw error;
    }
  }
  return client.listForgeWorkspaces(locationId, expectedRevision, signal);
}

export function canTrustRegisteredWorkspaceScope(
  scope: RegisteredWorkspaceScope,
  locations: readonly ForgeLocationEntry[],
  workspacesByLocation: ReadonlyMap<string, readonly ForgeWorkspaceEntry[]>,
): boolean {
  if (locations.length === 0) {
    return true;
  }
  const enabledLocation = locations.find(
    (loc) => loc.location_id === scope.locationId && loc.state === 'enabled',
  );
  if (enabledLocation === undefined) {
    return true;
  }
  const liveEntries = workspacesByLocation.get(scope.locationId);
  if (liveEntries === undefined) {
    return true;
  }
  return liveEntries.some((entry) => entry.workspace_id === scope.workspaceId);
}

export function synthesizeRegisteredForgeScope(
  scope: RegisteredWorkspaceScope,
  locations: readonly ForgeLocationEntry[],
  workspacesByLocation: ReadonlyMap<string, readonly ForgeWorkspaceEntry[]>,
): ForgeWorkspaceScope | null {
  if (!canTrustRegisteredWorkspaceScope(scope, locations, workspacesByLocation)) {
    return null;
  }
  return {
    workspace_id: scope.workspaceId,
    workspace_revision: scope.workspaceRevision,
    locator: {
      location_id: scope.locationId,
      expected_revision: scope.locationRevision,
      relative_root: decodeRelativeRootFromLocator(scope.locator),
    },
  };
}

export function isRegisteredScopeMatching(
  scope: ForgeWorkspaceScope | null,
  registeredScope: RegisteredWorkspaceScope | null,
  expectedLocator: string,
): boolean {
  return (
    scope !== null &&
    registeredScope !== null &&
    registeredScope.active &&
    registeredScope.workspaceId === scope.workspace_id &&
    registeredScope.locationId === scope.locator.location_id &&
    registeredScope.locationRevision === scope.locator.expected_revision &&
    registeredScope.workspaceRevision === scope.workspace_revision &&
    registeredScope.locator === expectedLocator
  );
}

function decodeRelativeRootFromLocator(locator: string): string {
  if (locator.startsWith('hf1:')) {
    const encoded = locator.split(':')[3];
    if (encoded !== undefined && encoded.length > 0 && typeof globalThis.atob === 'function') {
      try {
        const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
        const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
        const bytes = Uint8Array.from(globalThis.atob(padded), (ch) => ch.charCodeAt(0));
        const decoded = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
        if (decoded.length > 0) {
          return decoded;
        }
      } catch {
        // Fall back to raw locator
      }
    }
  }
  return locator;
}

function isRecoverableScopeLookupError(error: unknown): boolean {
  return error instanceof GatewayHttpError && (error.status === 404 || error.status === 409);
}

export async function refreshLaunchScopeOnce(params: {
  readonly client: GatewayClient;
  readonly workspaceId: WorkspaceId;
  readonly workspaceHostPath: string | null | undefined;
  readonly signal: AbortSignal | undefined;
}): Promise<{
  readonly workspaceId: WorkspaceId;
  readonly scope: ForgeWorkspaceScope;
  readonly registeredScope: ConsoleLaunchRegisteredScopeInput;
} | null> {
  const hostPath = params.workspaceHostPath?.trim() ?? '';
  if (hostPath.length === 0) {
    return null;
  }
  let targetProjectId: string = params.workspaceId;
  const listed = await params.client.fetchConsoleProjects(params.signal).catch((error: unknown) => {
    if (isRecoverableScopeLookupError(error)) return null;
    throw error;
  });
  const matched = listed?.projects.find(
    (item) =>
      item.hostPath === hostPath ||
      item.projectId === params.workspaceId ||
      item.workspaceId === params.workspaceId,
  );
  if (matched !== undefined) {
    targetProjectId = matched.projectId;
  } else {
    const displayName = hostPath.split('/').filter(Boolean).at(-1) ?? 'workspace';
    const upserted = await params.client
      .upsertConsoleProject(
        { projectId: params.workspaceId, displayName, hostPath },
        params.signal,
      )
      .catch((error: unknown) => {
        if (isRecoverableScopeLookupError(error)) return null;
        throw error;
      });
    targetProjectId =
      upserted?.projects.find((item) => item.hostPath === hostPath)?.projectId ?? targetProjectId;
  }
  const provisioned = await params.client
    .ensureConsoleProjectScope(targetProjectId, params.signal)
    .catch((error: unknown) => {
      if (isRecoverableScopeLookupError(error)) return null;
      throw error;
    });
  if (provisioned === null) {
    return null;
  }
  const wsId = parseWorkspaceId(provisioned.workspaceId);
  const locId = parseLocationId(provisioned.locationId);
  const locRev = parseLocationRevision(provisioned.locationRevision);
  const wsRev = parseWorkspaceRevision(provisioned.workspaceRevision);
  return {
    workspaceId: wsId,
    scope: {
      workspace_id: wsId,
      workspace_revision: wsRev,
      locator: {
        location_id: locId,
        expected_revision: locRev,
        relative_root: decodeRelativeRootFromLocator(provisioned.locator),
      },
    },
    registeredScope: {
      workspaceId: wsId,
      revision: parseScopeRevision(provisioned.scopeRevision),
      locationId: locId,
      locationRevision: locRev,
      workspaceRevision: wsRev,
      locator: provisioned.locator,
      active: provisioned.active,
    },
  };
}
