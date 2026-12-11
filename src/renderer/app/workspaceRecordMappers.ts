import type { GatewayClient } from '../api/gatewayClient';
import {
  fetchLocationWorkspacesWithFallback,
  synthesizeRegisteredForgeScope,
} from '../api/dagRunScopeRecovery';
import type {
  ConsoleProjectItem,
  ForgeLocationEntry,
  ForgeWorkspaceEntry,
  RegisteredWorkspaceScope,
} from '../api/types';
import type { DiscussionSessionSnapshot } from '../components/center/DiscussionRoom';
import {
  deduplicateWorkspaceRecords,
  normalizeProjectName,
  normalizeProjectPath,
} from '../components/sidebar/projectUniqueness';
import type { WorkspaceRecord } from './appContracts';

export function decodeForgeLocatorRelativeRoot(locator: string): string {
  if (locator.startsWith('hf1:')) {
    const parts = locator.split(':');
    const encodedRoot = parts[3];
    if (encodedRoot !== undefined && encodedRoot.length > 0 && typeof globalThis.atob === 'function') {
      try {
        const base64 = encodedRoot.replace(/-/g, '+').replace(/_/g, '/');
        const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
        const bytes = Uint8Array.from(globalThis.atob(padded), (character) => character.charCodeAt(0));
        const decoded = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
        if (decoded.length > 0) {
          return decoded;
        }
      } catch {
        // Fall through to raw locator below
      }
    }
  }
  return locator;
}

export function decodeForgeLocatorDisplayName(locator: string): string {
  const relativeRoot = decodeForgeLocatorRelativeRoot(locator);
  return relativeRoot.split('/').at(-1) ?? relativeRoot;
}

export function isAbsoluteHostPath(candidate: string): boolean {
  return candidate.startsWith('/') || /^[A-Za-z]:[\\/]/.test(candidate);
}

export function resolveWorkspaceHostPath(workspace: WorkspaceRecord | null): string | null {
  if (workspace === null) {
    return null;
  }
  const explicitHostPath = workspace.hostPath?.trim() ?? '';
  if (explicitHostPath.length > 0 && isAbsoluteHostPath(explicitHostPath)) {
    return explicitHostPath;
  }
  const candidate = decodeForgeLocatorRelativeRoot(workspace.locator).trim();
  if (isAbsoluteHostPath(candidate)) {
    return candidate;
  }
  return null;
}

export function discussionBelongsToWorkspace(
  session: DiscussionSessionSnapshot,
  workspace: WorkspaceRecord,
  listedWorkspaceIds: ReadonlySet<string>,
): boolean {
  if (session.workspaceId === workspace.workspaceId) {
    return true;
  }
  if (session.workspaceId === null || !listedWorkspaceIds.has(session.workspaceId)) {
    const sessionPath = normalizeProjectPath(session.workspacePath ?? '');
    const workspacePath = normalizeProjectPath(resolveWorkspaceHostPath(workspace) ?? '');
    return sessionPath.length > 0 && workspacePath.length > 0 && sessionPath === workspacePath;
  }
  return false;
}

export function consoleProjectToWorkspaceRecord(item: ConsoleProjectItem): WorkspaceRecord {
  return {
    workspaceId: item.workspaceId,
    projectId: item.projectId,
    displayName: item.displayName,
    locator: item.hostPath,
    hostPath: item.hostPath,
    scope: null,
    registeredScope: null,
    isLocalDraft: true,
  };
}

function collectHostPathIndexes(records: readonly WorkspaceRecord[]): {
  readonly byId: ReadonlyMap<string, string>;
  readonly byName: ReadonlyMap<string, string>;
} {
  const byId = new Map<string, string>();
  const byName = new Map<string, string>();
  for (const record of records) {
    const explicit = record.hostPath?.trim() ?? '';
    const candidate =
      explicit.length > 0 ? explicit : record.isLocalDraft ? record.locator.trim() : '';
    if (candidate.length === 0 || !isAbsoluteHostPath(candidate)) {
      continue;
    }
    if (!byId.has(record.workspaceId)) {
      byId.set(record.workspaceId, candidate);
    }
    const normName = normalizeProjectName(record.displayName);
    if (normName.length > 0 && !byName.has(normName)) {
      byName.set(normName, candidate);
    }
  }
  return { byId, byName };
}

export function mergeAndDeduplicateWorkspaces(
  records: readonly WorkspaceRecord[],
): readonly WorkspaceRecord[] {
  const { byId, byName } = collectHostPathIndexes(records);
  const enriched = records.map((record) => {
    const existing = record.hostPath?.trim() ?? '';
    if (existing.length > 0) {
      return record;
    }
    const fallback =
      byId.get(record.workspaceId) ?? byName.get(normalizeProjectName(record.displayName));
    return fallback !== undefined ? { ...record, hostPath: fallback } : record;
  });
  return deduplicateWorkspaceRecords(enriched);
}

export async function loadEnabledLocationWorkspaces(
  activeClient: GatewayClient,
  locations: readonly ForgeLocationEntry[],
  signal?: AbortSignal,
): Promise<ReadonlyMap<string, readonly ForgeWorkspaceEntry[]>> {
  const map = new Map<string, readonly ForgeWorkspaceEntry[]>();
  await Promise.all(
    locations.map(async (loc) => {
      if (loc.state !== 'enabled') {
        return;
      }
      try {
        map.set(
          loc.location_id,
          await fetchLocationWorkspacesWithFallback(
            activeClient,
            loc.location_id,
            loc.revision,
            signal,
          ),
        );
      } catch {
        // Omit failed location so transient RPC errors are not misclassified as ghost scopes.
      }
    }),
  );
  return map;
}

function mergeDraftWorkspacesIntoMap(
  byId: Map<string, WorkspaceRecord>,
  localDrafts: readonly WorkspaceRecord[],
): void {
  for (const draft of localDrafts) {
    const existing = byId.get(draft.workspaceId);
    if (existing === undefined) {
      byId.set(draft.workspaceId, draft);
      continue;
    }
    const existingHostPath = existing.hostPath?.trim() ?? '';
    const draftHostPath = draft.hostPath?.trim() ?? '';
    if (existingHostPath.length === 0 && draftHostPath.length > 0) {
      byId.set(draft.workspaceId, { ...existing, hostPath: draftHostPath });
    }
  }
}

export function buildWorkspaceRecords(
  locations: readonly ForgeLocationEntry[],
  workspacesByLocation: ReadonlyMap<string, readonly ForgeWorkspaceEntry[]>,
  scopes: readonly RegisteredWorkspaceScope[],
  localDrafts: readonly WorkspaceRecord[],
): readonly WorkspaceRecord[] {
  const byId = new Map<string, WorkspaceRecord>();

  for (const scope of scopes) {
    byId.set(scope.workspaceId, {
      workspaceId: scope.workspaceId,
      displayName: decodeForgeLocatorDisplayName(scope.locator),
      locator: scope.locator,
      scope: synthesizeRegisteredForgeScope(scope, locations, workspacesByLocation),
      registeredScope: scope,
      isLocalDraft: false,
    });
  }

  for (const location of locations) {
    const entries = workspacesByLocation.get(location.location_id) ?? [];
    for (const entry of entries) {
      const existing = byId.get(entry.workspace_id);
      byId.set(entry.workspace_id, {
        workspaceId: entry.workspace_id,
        displayName: entry.display_name,
        locator: entry.locator,
        scope: {
          workspace_id: entry.workspace_id,
          workspace_revision: entry.workspace_revision,
          locator: {
            location_id: location.location_id,
            expected_revision: location.revision,
            relative_root: decodeForgeLocatorRelativeRoot(entry.locator),
          },
        },
        registeredScope: existing?.registeredScope ?? null,
        isLocalDraft: false,
      });
    }
  }

  mergeDraftWorkspacesIntoMap(byId, localDrafts);
  return mergeAndDeduplicateWorkspaces(Array.from(byId.values()));
}
