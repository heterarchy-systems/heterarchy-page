import { i18n } from '../../i18n';

export interface ExistingProjectSummary {
  readonly workspaceId: string;
  readonly displayName: string;
  readonly locator: string;
  readonly relativeRoot?: string | undefined;
  readonly isLocalDraft?: boolean | undefined;
}

export interface ProjectDuplicateCandidate {
  readonly displayName: string;
  readonly hostPath: string;
}

export type ProjectDuplicateKind = 'path' | 'name';

export interface ProjectDuplicateMatch {
  readonly kind: ProjectDuplicateKind;
  readonly existing: ExistingProjectSummary;
  readonly message: string;
}

/**
 * Normalizes a local filesystem path or workspace locator for deterministic duplicate detection.
 * - Converts backslashes to forward slashes
 * - Collapses redundant `/` and `/./` segments
 * - Trims trailing slashes (preserving root `/`)
 */
export function normalizeProjectPath(rawPath: string): string {
  const trimmed = rawPath.trim().replace(/\\/g, '/');
  if (trimmed.length === 0) {
    return '';
  }
  const collapsed = trimmed.replace(/\/{2,}/g, '/').replace(/\/(?:\.\/)+/g, '/');
  if (collapsed === '/') {
    return '/';
  }
  return collapsed.replace(/\/+$/, '');
}

/** Normalizes a project display name for case- and whitespace-insensitive uniqueness checks. */
export function normalizeProjectName(rawName: string): string {
  return rawName.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

/** Infers a project display name from a local folder path. */
export function inferProjectDisplayName(hostPath: string): string {
  const normalized = normalizeProjectPath(hostPath);
  if (normalized.length === 0 || normalized === '/') {
    return '';
  }
  const segments = normalized.split('/');
  const last = segments.at(-1);
  return last !== undefined && last.length > 0 ? last : '';
}

function matchesExistingProjectPath(
  existing: ExistingProjectSummary,
  candidatePath: string,
): boolean {
  const existingLocator = normalizeProjectPath(existing.locator);
  if (existingLocator.length > 0 && existingLocator === candidatePath) {
    return true;
  }
  const existingRelativeRoot =
    existing.relativeRoot !== undefined ? normalizeProjectPath(existing.relativeRoot) : '';
  return (
    existingRelativeRoot.length > 0 &&
    existingRelativeRoot !== '.' &&
    existingRelativeRoot === candidatePath
  );
}

function resolveCandidateNormalizedName(candidate: ProjectDuplicateCandidate): string {
  const rawName =
    candidate.displayName.trim().length > 0
      ? candidate.displayName
      : inferProjectDisplayName(candidate.hostPath);
  return normalizeProjectName(rawName);
}

/**
 * Checks whether a candidate project duplicates an existing project by normalized path/locator
 * or by normalized display name. Path duplication is checked first so exact-folder re-adds
 * always surface the clearer path message.
 */
export function findDuplicateProject(
  existingProjects: readonly ExistingProjectSummary[],
  candidate: ProjectDuplicateCandidate,
): ProjectDuplicateMatch | null {
  const candidatePath = normalizeProjectPath(candidate.hostPath);
  if (candidatePath.length > 0) {
    const pathMatch = existingProjects.find((existing) =>
      matchesExistingProjectPath(existing, candidatePath),
    );
    if (pathMatch !== undefined) {
      return {
        kind: 'path',
        existing: pathMatch,
        message: i18n.t('projects.duplicatePath', { name: pathMatch.displayName }),
      };
    }
  }

  const candidateName = resolveCandidateNormalizedName(candidate);
  if (candidateName.length > 0) {
    const nameMatch = existingProjects.find(
      (existing) => normalizeProjectName(existing.displayName) === candidateName,
    );
    if (nameMatch !== undefined) {
      return {
        kind: 'name',
        existing: nameMatch,
        message: i18n.t('projects.duplicateName', { name: nameMatch.displayName }),
      };
    }
  }

  return null;
}

interface DeduplicableWorkspaceRecord {
  readonly workspaceId: string;
  readonly displayName: string;
  readonly locator: string;
  readonly isLocalDraft?: boolean | undefined;
}

interface WorkspaceDedupRegistry {
  readonly seenIds: Set<string>;
  readonly seenLocators: Set<string>;
  readonly seenNames: Set<string>;
}

function isDuplicateIdOrLocator(
  registry: WorkspaceDedupRegistry,
  workspaceId: string,
  normLocator: string,
): boolean {
  if (registry.seenIds.has(workspaceId)) {
    return true;
  }
  return normLocator.length > 0 && registry.seenLocators.has(normLocator);
}

function registerUniqueWorkspace(
  registry: WorkspaceDedupRegistry,
  workspaceId: string,
  normLocator: string,
  normName: string,
): void {
  registry.seenIds.add(workspaceId);
  if (normLocator.length > 0) {
    registry.seenLocators.add(normLocator);
  }
  if (normName.length > 0) {
    registry.seenNames.add(normName);
  }
}

function collectUniqueServerWorkspaces<T extends DeduplicableWorkspaceRecord>(
  records: readonly T[],
  registry: WorkspaceDedupRegistry,
  result: T[],
): void {
  for (const rec of records) {
    if (rec.isLocalDraft === true) {
      continue;
    }
    const normLocator = normalizeProjectPath(rec.locator);
    if (isDuplicateIdOrLocator(registry, rec.workspaceId, normLocator)) {
      continue;
    }
    registerUniqueWorkspace(
      registry,
      rec.workspaceId,
      normLocator,
      normalizeProjectName(rec.displayName),
    );
    result.push(rec);
  }
}

function appendUniqueLocalDrafts<T extends DeduplicableWorkspaceRecord>(
  records: readonly T[],
  registry: WorkspaceDedupRegistry,
  result: T[],
): void {
  for (const rec of records) {
    if (rec.isLocalDraft !== true) {
      continue;
    }
    const normLocator = normalizeProjectPath(rec.locator);
    const normName = normalizeProjectName(rec.displayName);
    if (isDuplicateIdOrLocator(registry, rec.workspaceId, normLocator)) {
      continue;
    }
    if (normName.length > 0 && registry.seenNames.has(normName)) {
      continue;
    }
    registerUniqueWorkspace(registry, rec.workspaceId, normLocator, normName);
    result.push(rec);
  }
}

/**
 * Deduplicates merged workspace records so server workspaces and local drafts never render
 * duplicate entries for the same `workspaceId`, normalized `locator`, or (for drafts) an
 * already-existing project `displayName`.
 */
export function deduplicateWorkspaceRecords<T extends DeduplicableWorkspaceRecord>(
  records: readonly T[],
): readonly T[] {
  const registry: WorkspaceDedupRegistry = {
    seenIds: new Set<string>(),
    seenLocators: new Set<string>(),
    seenNames: new Set<string>(),
  };
  const result: T[] = [];
  collectUniqueServerWorkspaces(records, registry, result);
  appendUniqueLocalDrafts(records, registry, result);
  return result;
}

export function unhideWorkspaceIds(hiddenSet: Set<string>, ids: Iterable<string>): void {
  for (const id of ids) {
    if (id.length > 0) {
      hiddenSet.delete(id);
    }
  }
}

export function filterVisibleWorkspacesByLocation<T extends { readonly workspace_id: string }>(
  workspacesByLocation: ReadonlyMap<string, readonly T[]>,
  hiddenIds: ReadonlySet<string>,
): ReadonlyMap<string, readonly T[]> {
  if (hiddenIds.size === 0) {
    return workspacesByLocation;
  }
  const filtered = new Map<string, readonly T[]>();
  for (const [locationId, entries] of workspacesByLocation.entries()) {
    filtered.set(
      locationId,
      entries.filter((entry) => !hiddenIds.has(entry.workspace_id)),
    );
  }
  return filtered;
}

export interface ItemMetadataTombstoneTargets<TMeta> {
  readonly hiddenWorkspaces: Set<string>;
  readonly metaByKey: Map<string, TMeta>;
  readonly dismissedThreadIds: Set<string>;
  readonly dismissedDagRunIds: Set<string>;
  readonly dismissedSwarmRunIds: Set<string>;
}

export function reconcileItemMetadataTombstones<
  TMeta extends {
    readonly itemKind: string;
    readonly itemId: string;
    readonly isDeleted: boolean;
  },
>(
  items: readonly TMeta[],
  persistedProjectIds: Iterable<string>,
  targets: ItemMetadataTombstoneTargets<TMeta>,
): void {
  for (const meta of items) {
    targets.metaByKey.set(`${meta.itemKind}:${meta.itemId}`, meta);
    if (meta.itemKind === 'workspace') {
      if (meta.isDeleted) {
        targets.hiddenWorkspaces.add(meta.itemId);
      } else {
        targets.hiddenWorkspaces.delete(meta.itemId);
      }
      continue;
    }
    if (!meta.isDeleted) {
      continue;
    }
    if (meta.itemKind === 'thread') {
      targets.dismissedThreadIds.add(meta.itemId);
    } else if (meta.itemKind === 'dag') {
      targets.dismissedDagRunIds.add(meta.itemId);
    } else if (meta.itemKind === 'swarm') {
      targets.dismissedSwarmRunIds.add(meta.itemId);
    }
  }
  unhideWorkspaceIds(targets.hiddenWorkspaces, persistedProjectIds);
}
