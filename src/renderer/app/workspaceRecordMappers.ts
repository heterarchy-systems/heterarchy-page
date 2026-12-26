import type { GatewayClient } from '../api/gatewayClient';
import { decodeForgeLocatorRelativeRoot } from '../api/dagRunScopeRecovery';
import type {
  ConsoleProjectItem,
  ForgeLocationEntry,
  ForgeWorkspaceEntry,
} from '../api/types';
import type { DiscussionSessionSnapshot } from '../components/center/DiscussionRoom';
import {
  deduplicateWorkspaceRecords,
  normalizeProjectName,
  normalizeProjectPath,
} from '../components/sidebar/projectUniqueness';
import type { WorkspaceRecord } from './appContracts';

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
          await activeClient.listForgeWorkspaceScopeSnapshot(loc.location_id, loc.revision, signal),
        );
      } catch {
        // Omit failed location so transient RPC errors are not read as an empty location.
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
    const path = existing.hostPath?.trim() || draft.hostPath?.trim();
    byId.set(draft.workspaceId, {
      ...existing,
      projectId: draft.projectId ?? existing.projectId,
      hostPath: path || existing.hostPath,
    });
  }
}

export function buildWorkspaceRecords(
  locations: readonly ForgeLocationEntry[],
  workspacesByLocation: ReadonlyMap<string, readonly ForgeWorkspaceEntry[]>,
  localDrafts: readonly WorkspaceRecord[],
): readonly WorkspaceRecord[] {
  const byId = new Map<string, WorkspaceRecord>();

  for (const location of locations) {
    const entries = workspacesByLocation.get(location.location_id) ?? [];
    for (const entry of entries) {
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
        isLocalDraft: false,
      });
    }
  }

  mergeDraftWorkspacesIntoMap(byId, localDrafts);
  return mergeAndDeduplicateWorkspaces(Array.from(byId.values()));
}
